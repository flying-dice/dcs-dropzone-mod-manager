import { Inject, Injectable, Logger } from '@nestjs/common'
import { SettingsManager } from '../manager/settings.manager'
import { getRegistryEntry, getRegistryIndex } from '../../lib/client'
import {
  EntryIndexHydrated,
  EntryIndexSimple,
  EntryIndexVersionsItem,
  RegistryIndex
} from '../../lib/types'
import { GithubRegistryService } from './github-registry.service'
import { DcsUserFilesService } from './dcs-user-files.service'

@Injectable()
export class RegistryService {
  private readonly logger = new Logger(RegistryService.name)

  @Inject()
  protected settingsManager: SettingsManager

  @Inject()
  protected githubRegistryService: GithubRegistryService

  @Inject()
  protected dcsUserFilesService: DcsUserFilesService

  async getRegistryIndex(): Promise<RegistryIndex> {
    const source = await this.settingsManager.getRegistrySource()
    if (source === 'github') {
      this.logger.debug('Using GitHub registry source for index')
      return this.githubRegistryService.getRegistryIndex()
    }
    if (source === 'dcs') {
      this.logger.debug('Using DCS User Files registry source for index')
      return this.dcsUserFilesService.getRegistryIndex()
    }
    const baseURL = await this.settingsManager.getRegistryUrl()
    const { data } = await getRegistryIndex({ baseURL })
    return data
  }

  async getRegistryEntryIndex(modId: string): Promise<EntryIndexHydrated> {
    const source = await this.settingsManager.getRegistrySource()
    if (source === 'github') {
      this.logger.debug(`Using GitHub registry source for entry ${modId}`)
      return this.githubRegistryService.getRegistryEntryIndex(modId)
    }
    if (source === 'dcs') {
      this.logger.debug(`Using DCS User Files registry source for entry ${modId}`)
      return this.dcsUserFilesService.getRegistryEntryIndex(modId)
    }

    const baseURL = await this.settingsManager.getRegistryUrl()
    const { data } = await getRegistryEntry(modId, { baseURL })
    const hydratedData = data as EntryIndexHydrated
    if (data.dependencies) {
      hydratedData.dependencies = await Promise.all(
        data.dependencies.map<Promise<EntryIndexSimple>>(async (it) => {
          const { data: depData } = await getRegistryEntry(it, {
            baseURL
          })
          return {
            id: depData.id,
            name: depData.name
          } as EntryIndexSimple
        })
      )
    }
    return hydratedData
  }

  async getLatestVersion(modId: string): Promise<EntryIndexVersionsItem | undefined> {
    this.logger.debug(`Getting latest version for modId ${modId} from Registry`)
    const { latest, versions } = await this.getRegistryEntryIndex(modId)

    return versions.find((it) => it.version === latest)
  }

  async getVersion(modId: string, version: string): Promise<EntryIndexVersionsItem | undefined> {
    this.logger.debug(`Getting version ${version} for modId ${modId} from Registry`)
    const { versions } = await this.getRegistryEntryIndex(modId)

    return versions.find((it) => it.version === version)
  }

  async getVersions(modId: string): Promise<string[]> {
    this.logger.debug(`Getting all versions Ids for modId ${modId} from Registry`)
    const { versions } = await this.getRegistryEntryIndex(modId)

    return versions.map((it) => it.version)
  }
}
