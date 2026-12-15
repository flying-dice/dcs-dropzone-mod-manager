import { EntryIndexHydrated } from '../../../lib/types'
import { client } from '../client'
import { showErrorNotification, showSuccessNotification } from '../utils/notifications'
import { useSubscriptions } from './useSubscriptions'

export const useRegistrySubscriber = (registryEntry: EntryIndexHydrated) => {
  const allSubscriptions = useSubscriptions()

  const subscription = allSubscriptions.data?.find(
    (it) => it.subscription.modId === registryEntry.id
  )
  const isSubscribed = Boolean(subscription)
  const isEnabled = Boolean(subscription?.state.enabled)
  const isDownloading = Boolean(
    subscription && subscription.state.progress < 100 && !subscription.state.isFailed
  )

  const enable = async () => {
    const enabled = await client.toggleMod.mutate({ modId: registryEntry.id, enableOnly: true })
    if (enabled && registryEntry.dependencies) {
      await Promise.all(
        registryEntry.dependencies.map((dep) =>
          client.toggleMod.mutate({ modId: dep.id, enableOnly: true })
        )
      )
    }
    return enabled
  }

  return {
    subscription,
    isSubscribed,
    isEnabled,
    isDownloading,

    /** Download and unpack the mod (and its dependencies), without enabling them. */
    download: async () => {
      try {
        await client.subscribe.mutate({ modId: registryEntry.id })
        if (registryEntry.dependencies) {
          await Promise.all(
            registryEntry.dependencies.map((dep) => client.subscribe.mutate({ modId: dep.id }))
          )
        }
        showSuccessNotification(`Downloaded ${registryEntry.name}`)
      } catch (e) {
        showErrorNotification(e)
      } finally {
        await allSubscriptions.mutate()
      }
    },

    /** Download if needed, then enable the mod and its dependencies for use in game. */
    useMod: async () => {
      try {
        if (!isSubscribed) {
          await client.subscribe.mutate({ modId: registryEntry.id })
          if (registryEntry.dependencies) {
            await Promise.all(
              registryEntry.dependencies.map((dep) => client.subscribe.mutate({ modId: dep.id }))
            )
          }
        }
        await enable()
        showSuccessNotification(`${registryEntry.name} is ready to use`)
      } catch (e) {
        showErrorNotification(e)
      } finally {
        await allSubscriptions.mutate()
      }
    },

    disable: async () => {
      try {
        await client.toggleMod.mutate({ modId: registryEntry.id })
        showSuccessNotification(`Disabled ${registryEntry.name}`)
      } catch (e) {
        showErrorNotification(e)
      } finally {
        await allSubscriptions.mutate()
      }
    },

    subscribe: async () => {
      try {
        console.log('Subscribed to registry entry:', registryEntry)
        await client.subscribe.mutate({ modId: registryEntry.id })
        if (registryEntry.dependencies) {
          for (const dependency of registryEntry.dependencies) {
            try {
              await client.subscribe.mutate({ modId: dependency.id })
              showSuccessNotification(`Subscribed to ${dependency.name}`)
            } catch (e) {
              // Ignore errors for now
              console.error('Failed to subscribe to dependency:', dependency, e)
              showErrorNotification(e)
            }
          }
        }
        showSuccessNotification(`Subscribed to ${registryEntry.name}`)
      } catch (e) {
        showErrorNotification(e)
      } finally {
        await allSubscriptions.mutate()
      }
    },

    unsubscribe: async () => {
      try {
        console.log('Unsubscribed from registry entry:', registryEntry)
        await client.unsubscribe.mutate({ modId: registryEntry.id })
        showSuccessNotification(`Unsubscribed from ${registryEntry.name}`)
      } catch (e) {
        showErrorNotification(e)
      } finally {
        await allSubscriptions.mutate()
      }
    }
  }
}
