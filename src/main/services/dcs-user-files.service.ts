import { Injectable, Logger } from '@nestjs/common'
import axios from 'axios'
import { EntryIndexHydrated, EntryIndexVersionsItem, RegistryIndex } from '../../lib/types'

const BASE = 'https://files.digitalcombatsimulator.com/en/files'
const MAX_PAGES = 2 // ~20 files per page; keep the initial library small and fast
const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9'
}

/**
 * Scrapes the DCS User Files website (files.digitalcombatsimulator.com) and
 * exposes it as a third, parallel registry source.
 *
 * Each user file is turned into an installable "mod": the downloadable archive
 * is fetched, unpacked into the release write directory and symlinked into the
 * DCS Saved Games folder using the app's existing asset-task pipeline.
 */
@Injectable()
export class DcsUserFilesService {
  private readonly logger = new Logger(DcsUserFilesService.name)

  private decode(value: string | undefined): string {
    return value
      ? value
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<[^>]+>/g, '')
          .replace(/&quot;/g, '"')
          .replace(/&#039;|&apos;/g, "'")
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/\r/g, '')
          .trim()
      : ''
  }

  private match(html: string, pattern: RegExp): string {
    return (html.match(pattern) || [])[1] ?? ''
  }

  private cache = new Map<string, { at: number; html: string }>()
  private readonly CACHE_MS = 10 * 60 * 1000

  private async getHtml(url: string): Promise<string> {
    const cached = this.cache.get(url)
    if (cached && Date.now() - cached.at < this.CACHE_MS) {
      return cached.html
    }
    const { data } = await axios.get<string>(url, {
      responseType: 'text',
      timeout: 30000,
      headers: HEADERS
    })
    this.cache.set(url, { at: Date.now(), html: data })
    return data
  }

  /** List file ids from the first few pages of the user-files catalogue. */
  private async listIds(): Promise<string[]> {
    const ids = new Set<string>()
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = page === 1 ? `${BASE}/index.php` : `${BASE}/?PAGEN_1=${page}`
      try {
        const html = await this.getHtml(url)
        for (const match of html.matchAll(/href="\/en\/files\/(\d+)\/"[^>]*>([^<]*)</g)) {
          if (match[1]) ids.add(match[1])
        }
      } catch (e) {
        this.logger.warn(`Failed to read user files page ${page}: ${e.message}`)
      }
    }
    return [...ids]
  }

  async getRegistryIndex(): Promise<RegistryIndex> {
    const ids = await this.listIds()
    const results = await Promise.all(
      ids.map(async (id) => {
        try {
          const html = await this.getHtml(`${BASE}/${id}/`)
          const name = this.decode(this.match(html, /<h1[^>]*>([\s\S]*?)<\/h1>/))
          const description = this.decode(
            this.match(html, /<meta name="description" content="([^"]*)"/)
          )
          const imageUrl = this.match(html, /<meta property="og:image" content="([^"]*)"/)
          const type = this.decode(this.match(html, /filter\/type-is-[^"]*"[^>]*>([^<]*)</))
          const author = this.decode(this.match(html, /filter\/user-is-[^"]*"[^>]*>([^<]*)</))
          const tags = [...html.matchAll(/\/en\/files\/search\/\?tags=([^"&]+)/g)].map((m) =>
            decodeURIComponent(m[1])
          )
          return {
            id: `dcs-${id}`,
            name: name || `DCS User File ${id}`,
            description: description || type || 'Community file from DCS User Files',
            category: type || 'User File',
            tags: [...new Set(tags)].slice(0, 10),
            authors: author ? [{ name: author }] : [],
            latest: 'user-file',
            imageUrl,
            dependencies: undefined
          }
        } catch (e) {
          this.logger.warn(`Skipping DCS user file ${id}: ${e.message}`)
          return undefined
        }
      })
    )
    return results.filter((it): it is NonNullable<typeof it> => it !== undefined)
  }

  async getRegistryEntryIndex(modId: string): Promise<EntryIndexHydrated> {
    const id = modId.replace(/^dcs-/, '')
    const html = await this.getHtml(`${BASE}/${id}/`)

    const name = this.decode(this.match(html, /<h1[^>]*>([\s\S]*?)<\/h1>/))
    const description = this.decode(this.match(html, /<meta name="description" content="([^"]*)"/))
    const imageUrl = this.match(html, /<meta property="og:image" content="([^"]*)"/)
    const downloadUrl = this.match(html, /href="(https?:\/\/[^"]*userfiles[^"]*\.(?:7z|zip|rar))"/i)
    const type = this.decode(this.match(html, /filter\/type-is-[^"]*"[^>]*>([^<]*)</))
    const author = this.decode(this.match(html, /filter\/user-is-[^"]*"[^>]*>([^<]*)</))
    const tags = [
      ...new Set(
        [...html.matchAll(/\/en\/files\/search\/\?tags=([^"&]+)/g)].map((m) =>
          decodeURIComponent(m[1])
        )
      )
    ].slice(0, 10)

    if (!downloadUrl) {
      throw new Error(`No downloadable archive found for DCS user file ${id}`)
    }

    const versions: EntryIndexVersionsItem[] = [
      {
        name: 'User File',
        version: 'user-file',
        date: new Date().toISOString(),
        releasepage: `${BASE}/${id}/`,
        assets: [
          {
            remoteSource: downloadUrl,
            // Source '' = the whole extracted archive; target installs it as a
            // mod folder under the user's Saved Games/DCS/Mods directory.
            links: [{ source: '', target: `{{DCS_USER_DIR}}/Mods/${modId}` }]
          }
        ]
      }
    ]

    return {
      id: modId,
      name: name || `DCS User File ${id}`,
      description: description || type || 'Community file from DCS User Files',
      category: type || 'User File',
      tags,
      authors: author ? [{ name: author }] : [],
      latest: 'user-file',
      homepage: `${BASE}/${id}/`,
      license: 'See DCS User Files listing',
      imageUrl,
      content: Buffer.from(`# ${name}\n\n${description}`).toString('base64'),
      versions,
      dependencies: undefined
    }
  }
}
