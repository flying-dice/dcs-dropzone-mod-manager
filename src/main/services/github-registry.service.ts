import { Injectable, Logger } from '@nestjs/common'
import axios from 'axios'
import YAML from 'yaml'
import {
  EntryIndexHydrated,
  EntryIndexSimple,
  EntryIndexVersionsItem,
  RegistryIndex
} from '../../lib/types'
import { GITHUB_REGISTRY_BRANCH, GITHUB_REGISTRY_REPO } from '../../lib/registry'

type GithubTreeEntry = { path: string; type: string }

const apiBase = `https://api.github.com/repos/${GITHUB_REGISTRY_REPO}`
const rawBase = `https://raw.githubusercontent.com/${GITHUB_REGISTRY_REPO}/${GITHUB_REGISTRY_BRANCH}`
const headers = { Accept: 'application/vnd.github+json' }

/**
 * Builds the same index/entry objects as the hosted registry API, but straight
 * from the GitHub repository's index.yaml / index.md files. This is the
 * fallback source used when the official registry server is unavailable.
 *
 * Uses one recursive tree request to discover all files (GitHub's API is
 * rate-limited to 60 requests/hour unauthenticated), then reads file contents
 * from raw.githubusercontent.com which is not subject to that limit.
 */
@Injectable()
export class GithubRegistryService {
  private readonly logger = new Logger(GithubRegistryService.name)

  /** Fetch the whole repo tree once, lazily, and share it across calls. */
  private treePromise?: Promise<GithubTreeEntry[]>

  private getTree(): Promise<GithubTreeEntry[]> {
    if (!this.treePromise) {
      this.treePromise = axios
        .get<{ tree: GithubTreeEntry[]; truncated: boolean }>(
          `${apiBase}/git/trees/${GITHUB_REGISTRY_BRANCH}?recursive=1`,
          { headers }
        )
        .then(({ data }) => {
          if (data.truncated) {
            this.logger.warn('GitHub registry tree was truncated')
          }
          return data.tree
        })
        .catch((e) => {
          this.treePromise = undefined
          throw e
        })
    }
    return this.treePromise
  }

  private async fetchText(path: string): Promise<string> {
    const { data } = await axios.get<string>(`${rawBase}/${path}`, { responseType: 'text' })
    return data
  }

  private async listMods(): Promise<string[]> {
    const tree = await this.getTree()
    const mods = new Set<string>()
    for (const entry of tree) {
      const match = entry.path.match(/^registry\/([a-z0-9-]+)\/index\.yaml$/)
      if (match) mods.add(match[1])
    }
    return [...mods]
  }

  private async findImage(mod: string): Promise<string | undefined> {
    const tree = await this.getTree()
    const image = tree.find((entry) =>
      new RegExp(`^registry/${mod}/index\\.(png|jpg|jpeg)$`, 'i').test(entry.path)
    )
    return image ? `${rawBase}/${image.path}` : undefined
  }

  private normalizeAuthors(authors: unknown): { name: string; avatar?: string; url?: string }[] {
    if (!Array.isArray(authors)) return []
    return authors.map((it) => (typeof it === 'string' ? { name: it } : it))
  }

  private normalizeDate(value: unknown): string {
    return value ? new Date(String(value)).toISOString() : new Date(0).toISOString()
  }

  async getRegistryIndex(): Promise<RegistryIndex> {
    const mods = await this.listMods()
    const results = await Promise.all(
      mods.map(async (mod) => {
        try {
          const yaml = YAML.parse(await this.fetchText(`registry/${mod}/index.yaml`))
          const imageUrl = await this.findImage(mod)
          return {
            id: mod,
            name: String(yaml.name ?? mod),
            description: String(yaml.description ?? ''),
            category: String(yaml.category ?? ''),
            tags: Array.isArray(yaml.tags) ? yaml.tags.map(String) : [],
            authors: this.normalizeAuthors(yaml.authors),
            latest: String(yaml.latest ?? ''),
            imageUrl: imageUrl ?? '',
            dependencies: Array.isArray(yaml.dependencies)
              ? yaml.dependencies.map(String)
              : undefined
          }
        } catch (e) {
          this.logger.warn(`Skipping registry mod ${mod}: ${e.message}`)
          return undefined
        }
      })
    )
    return results.filter((it): it is NonNullable<typeof it> => it !== undefined)
  }

  async getRegistryEntryIndex(modId: string): Promise<EntryIndexHydrated> {
    const [rawYaml, content, imageUrl] = await Promise.all([
      this.fetchText(`registry/${modId}/index.yaml`),
      this.fetchText(`registry/${modId}/index.md`),
      this.findImage(modId)
    ])
    const yaml = YAML.parse(rawYaml)

    const versions: EntryIndexVersionsItem[] = Array.isArray(yaml.versions)
      ? yaml.versions.map((v) => ({
          releasepage: String(v.releasepage ?? ''),
          name: String(v.name ?? ''),
          version: String(v.version ?? ''),
          date: this.normalizeDate(v.date),
          exePath: v.exePath ? String(v.exePath) : undefined,
          assets: Array.isArray(v.assets)
            ? v.assets.map((a) => ({
                remoteSource: String(a.remoteSource ?? ''),
                links: Array.isArray(a.links)
                  ? a.links.map((l) => ({
                      source: String(l.source ?? ''),
                      target: String(l.target ?? ''),
                      runonstart: l.runonstart ? Boolean(l.runonstart) : undefined
                    }))
                  : []
              }))
            : []
        }))
      : []

    const dependencies: EntryIndexSimple[] | undefined = Array.isArray(yaml.dependencies)
      ? await Promise.all(
          yaml.dependencies.map(async (id: string) => {
            try {
              const dep = await this.fetchText(`registry/${id}/index.yaml`)
              const depYaml = YAML.parse(dep)
              return { id, name: String(depYaml.name ?? id) } as EntryIndexSimple
            } catch {
              return { id, name: id } as EntryIndexSimple
            }
          })
        )
      : undefined

    return {
      id: modId,
      name: String(yaml.name ?? modId),
      description: String(yaml.description ?? ''),
      category: String(yaml.category ?? ''),
      tags: Array.isArray(yaml.tags) ? yaml.tags.map(String) : [],
      authors: this.normalizeAuthors(yaml.authors),
      latest: String(yaml.latest ?? ''),
      homepage: String(yaml.homepage ?? ''),
      license: String(yaml.license ?? ''),
      imageUrl: imageUrl ?? '',
      content: Buffer.from(content).toString('base64'),
      versions,
      dependencies
    }
  }
}
