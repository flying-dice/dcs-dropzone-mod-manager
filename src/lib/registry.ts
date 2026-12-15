export const DEFAULT_REGISTRY_URL = 'https://dcs-dropzone.app'

/** GitHub repository that stores the community registry as index.yaml / index.md files. */
export const GITHUB_REGISTRY_REPO = 'flying-dice/dcs-dropzone-registry'
export const GITHUB_REGISTRY_BRANCH = 'main'

export type RegistrySource = 'api' | 'github' | 'dcs'
export const DEFAULT_REGISTRY_SOURCE: RegistrySource = 'api'
export const REGISTRY_SOURCE_SETTING = 'registrySource'
