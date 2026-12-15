import {
  Alert,
  Anchor,
  AppShell,
  Avatar,
  AvatarGroup,
  Badge,
  Breadcrumbs,
  Button,
  Divider,
  Group,
  LoadingOverlay,
  ScrollArea,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
  TypographyStylesProvider,
  Image,
  Center
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { marked } from 'marked'
import type React from 'react'
import { useEffect, useState } from 'react'
import { MdOutlineCategory } from 'react-icons/md'
import { VscCheck, VscClose } from 'react-icons/vsc'
import { useNavigate, useParams } from 'react-router-dom'
import type { EntryIndexHydrated } from '../../../lib/types'
import { ReleaseSummary } from '../components/release-summary'
import { useRegistrySubscriber } from '../hooks/useRegistrySubscriber'
import { useRegistryEntry } from '../hooks/useRegistryEntry'
import { showNotification } from '@mantine/notifications'
import { useAsync } from 'react-use'
import { client } from '@renderer/client'
import { chunks } from '@renderer/utils/arrays'
import { describeRegistryError } from '@renderer/utils/registry-error'

export const RegistryEntryPage: React.FC = () => {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()

  const { index } = useRegistryEntry(id!)

  useEffect(() => {
    if (typeof index.data === 'string') {
      showNotification({
        color: 'red',
        title: 'Error',
        message: `Registry Entry with ID ${id} not found`
      })
      navigate('/library')
    }
  }, [id, index.data])

  return (
    <>
      <LoadingOverlay visible={index.isLoading} />
      {index.error ? (
        <Alert color={'red'} title={'Library temporarily unavailable'}>
          {describeRegistryError(index.error)}
        </Alert>
      ) : (
        <>
          {typeof index.data !== 'string' && typeof index.data !== 'undefined' && (
            <_RegistryEntryPage entry={index.data} />
          )}
          {!index.isLoading && typeof index.data === 'string' && (
            <Alert color={'red'}>Registry Entry with ID {id} not found</Alert>
          )}
        </>
      )}
    </>
  )
}

export type RegistryEntryPageProps = {
  entry: EntryIndexHydrated
}
export const _RegistryEntryPage: React.FC<RegistryEntryPageProps> = ({ entry }) => {
  const navigate = useNavigate()
  const registrySubscriber = useRegistrySubscriber(entry)
  const [isMouseOver, mouseOver] = useDisclosure(false)

  const latestRelease = entry.versions.find((it) => it.version === entry.latest)
  const url = useAsync(() => client.getRegistryUrl.query(), [])
  const [showMoreReleases, setShowMoreReleases] = useState(false)

  return (
    <Stack>
      <Breadcrumbs>
        <Anchor size={'sm'} onClick={() => navigate('/library')}>
          Library
        </Anchor>
        <Anchor size={'sm'}>{entry.name}</Anchor>
      </Breadcrumbs>

      {/* Primary actions: download the files or enable the mod in-game. */}
      <Group gap={'sm'} pb={'md'}>
        <Button
          size={'sm'}
          loading={registrySubscriber.isDownloading}
          disabled={registrySubscriber.isEnabled || entry.versions.length === 0}
          onClick={() => registrySubscriber.useMod()}
          leftSection={<VscCheck />}
        >
          {registrySubscriber.isEnabled
            ? 'In use'
            : registrySubscriber.isSubscribed
              ? 'Use this mod'
              : 'Download & use this mod'}
        </Button>
        <Button
          size={'sm'}
          variant={'default'}
          loading={registrySubscriber.isDownloading}
          disabled={registrySubscriber.isSubscribed || entry.versions.length === 0}
          onClick={() => registrySubscriber.download()}
        >
          Download only
        </Button>
        {registrySubscriber.isDownloading && (
          <Badge color={'blue'} variant={'light'}>
            Downloading… {Math.round(registrySubscriber.subscription?.state.progress ?? 0)}%
          </Badge>
        )}
      </Group>

      <TypographyStylesProvider className={'readme'} pr={300} pb={'xl'}>
        <div
          dangerouslySetInnerHTML={{
            __html: marked.parse(atob(entry.content))
          }}
        />
      </TypographyStylesProvider>
      <AppShell.Aside w={300}>
        <ScrollArea>
          <Stack p={'md'}>
            <Stack gap={'xs'}>
              <Title order={4} fw={500}>
                About
              </Title>
              {url.value && (
                <Center>
                  <Image
                    src={
                      entry.imageUrl.startsWith('http')
                        ? entry.imageUrl
                        : `${url.value}/${entry.imageUrl}`
                    }
                    fit="contain"
                    alt="preview"
                    radius="sm"
                  />
                </Center>
              )}
              <TextInput
                readOnly
                variant={'unstyled'}
                leftSection={<MdOutlineCategory />}
                value={entry.category}
              />
              <Textarea
                readOnly
                variant={'unstyled'}
                autosize
                size={'sm'}
                value={entry.description}
              />
              <Group gap={'xs'}>
                {entry.tags.map((it) => (
                  <Badge variant={'light'} key={it} size={'sm'}>
                    {it}
                  </Badge>
                ))}
              </Group>

              <Text size={'sm'} c={'dimmed'}>
                {entry.license}
              </Text>
            </Stack>

            <Stack gap={'xs'}>
              {registrySubscriber.isSubscribed ? (
                <Button
                  size={'sm'}
                  variant={'default'}
                  onClick={() => registrySubscriber.unsubscribe()}
                  leftSection={isMouseOver ? <VscClose /> : <VscCheck />}
                  onMouseEnter={mouseOver.open}
                  onMouseLeave={mouseOver.close}
                >
                  {isMouseOver ? 'Unsubscribe' : 'Subscribed'}
                </Button>
              ) : (
                <Button
                  size={'sm'}
                  variant={'default'}
                  onClick={() => registrySubscriber.subscribe()}
                >
                  Subscribe
                </Button>
              )}
            </Stack>

            <Divider color={'gray'} />

            <Stack gap={'xs'}>
              <Title order={4} fw={500}>
                Authors
              </Title>
              {Array.from(chunks(entry.authors, 9)).map((chunk, i) => (
                <AvatarGroup key={i}>
                  {chunk.map((it) => (
                    <Avatar key={it.name} src={it.url} alt={it.name}>
                      {it.name.slice(0, 2)}
                    </Avatar>
                  ))}
                </AvatarGroup>
              ))}
            </Stack>

            <Divider color={'gray'} />

            <Stack gap={'xs'}>
              <Title order={4} fw={500}>
                Links
              </Title>
              <Anchor href={entry.homepage} target={'_blank'}>
                Homepage
              </Anchor>
            </Stack>

            <Divider color={'gray'} />

            <Divider color={'gray'} />
            <Stack gap={'xs'}>
              <Group justify={'space-between'}>
                <Title order={4} fw={500}>
                  Dependencies
                </Title>
              </Group>
              {entry.dependencies ? (
                <Stack gap={'xs'}>
                  {entry.dependencies.map((dependency) => (
                    <Anchor
                      key={dependency.id}
                      onClick={() => navigate(`/library/${dependency.id}`)}
                    >
                      {dependency.name || dependency.id}
                    </Anchor>
                  ))}
                </Stack>
              ) : (
                <Text>No Dependencies Found</Text>
              )}
            </Stack>

            <Stack gap={'xs'}>
              <Group justify={'space-between'}>
                <Title order={4} fw={500}>
                  Releases
                </Title>
              </Group>
              {latestRelease ? (
                <ReleaseSummary release={latestRelease} latest />
              ) : (
                <Text>No Release Found</Text>
              )}
              {entry.versions.length > 1 && (
                <>
                  <Text
                    size={'xs'}
                    c={'dimmed'}
                    onClick={() => setShowMoreReleases((prev) => !prev)}
                  >
                    {showMoreReleases
                      ? 'Hide releases'
                      : `${entry.versions.length - 1} more releases`}
                  </Text>
                  <Stack>
                    {showMoreReleases &&
                      entry.versions
                        .filter((it) => it.version !== entry.latest)
                        .sort((a, b) => +new Date(b.date) - +new Date(a.date))
                        .map((release) => (
                          <ReleaseSummary key={release.version} release={release} />
                        ))}
                  </Stack>
                </>
              )}
            </Stack>
          </Stack>
        </ScrollArea>
      </AppShell.Aside>
    </Stack>
  )
}
