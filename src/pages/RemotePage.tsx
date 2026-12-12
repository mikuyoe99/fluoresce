import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getSessionApi } from '@jellyfin/sdk/lib/utils/api/session-api'
import {
  GeneralCommandType,
  PlaystateCommand,
} from '@jellyfin/sdk/lib/generated-client/models'
import {
  FastForward,
  Pause,
  Play,
  Rewind,
  SkipBack,
  SkipForward,
  Smartphone,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

export function RemotePage() {
  const { api, session } = useAuth()
  const [selectedSessionId, setSelectedSessionId] = useState<string>('')
  const [feedback, setFeedback] = useState<string | null>(null)

  const { data: sessions } = useQuery({
    queryKey: ['remote-sessions', session?.userId],
    enabled: Boolean(api && session?.userId),
    refetchInterval: 4_000,
    queryFn: async () => {
      const res = await getSessionApi(api!).getSessions({
        activeWithinSeconds: 300,
      })
      return (res.data || []).filter((s) => s.SupportsRemoteControl)
    },
  })

  const activeSession =
    sessions?.find((s) => s.Id === selectedSessionId) || sessions?.[0]

  const sendPlaystate = async (command: PlaystateCommand, label: string) => {
    if (!api || !activeSession?.Id) return
    await getSessionApi(api).sendPlaystateCommand({
      sessionId: activeSession.Id,
      command,
      controllingUserId: session?.userId,
    })
    setFeedback(`已发送：${label}`)
    window.setTimeout(() => setFeedback(null), 1500)
  }

  const sendGeneral = async (command: GeneralCommandType, label: string) => {
    if (!api || !activeSession?.Id) return
    await getSessionApi(api).sendGeneralCommand({
      sessionId: activeSession.Id,
      command,
    })
    setFeedback(`已发送：${label}`)
    window.setTimeout(() => setFeedback(null), 1500)
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <Smartphone className="size-6 text-primary" />
          局域网遥控器
        </h1>
        <p className="text-sm text-muted-foreground">
          在手机浏览器打开此页面，即可遥控电脑或电视端正在播放的 Jellyfin 客户端
        </p>
      </div>

      {/* Session Picker */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">选择受控设备</CardTitle>
          <CardDescription>
            {sessions && sessions.length > 0
              ? `发现 ${sessions.length} 台支持远程控制的设备`
              : '暂无支持远程控制的活跃设备，请先在另一端打开播放器'}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {sessions?.map((s) => (
            <Button
              key={s.Id}
              size="sm"
              variant={activeSession?.Id === s.Id ? 'default' : 'outline'}
              onClick={() => setSelectedSessionId(s.Id || '')}
            >
              {s.DeviceName || s.Client} ({s.UserName})
            </Button>
          ))}
        </CardContent>
      </Card>

      {activeSession ? (
        <Card>
          <CardHeader className="text-center">
            <div className="mx-auto">
              <Badge variant="secondary">
                {activeSession.NowPlayingItem
                  ? `正在播放：${activeSession.NowPlayingItem.Name}`
                  : '设备在线空闲'}
              </Badge>
            </div>
            {feedback ? (
              <p className="pt-2 text-xs text-primary">{feedback}</p>
            ) : null}
          </CardHeader>

          <CardContent className="space-y-6">
            <div className="flex items-center justify-center gap-4">
              <Button
                size="icon"
                variant="outline"
                className="size-12 rounded-full"
                onClick={() =>
                  void sendPlaystate(PlaystateCommand.PreviousTrack, '上一集')
                }
                title="上一集"
              >
                <SkipBack className="size-5" />
              </Button>
              <Button
                size="icon"
                variant="outline"
                className="size-12 rounded-full"
                onClick={() =>
                  void sendPlaystate(PlaystateCommand.Rewind, '快退')
                }
                title="快退"
              >
                <Rewind className="size-5" />
              </Button>
              <Button
                size="icon"
                className="size-16 rounded-full"
                onClick={() =>
                  void sendPlaystate(PlaystateCommand.PlayPause, '播放/暂停')
                }
                title="播放 / 暂停"
              >
                {activeSession.PlayState?.IsPaused ? (
                  <Play className="size-7 fill-current" />
                ) : (
                  <Pause className="size-7" />
                )}
              </Button>
              <Button
                size="icon"
                variant="outline"
                className="size-12 rounded-full"
                onClick={() =>
                  void sendPlaystate(PlaystateCommand.FastForward, '快进')
                }
                title="快进"
              >
                <FastForward className="size-5" />
              </Button>
              <Button
                size="icon"
                variant="outline"
                className="size-12 rounded-full"
                onClick={() =>
                  void sendPlaystate(PlaystateCommand.NextTrack, '下一集')
                }
                title="下一集"
              >
                <SkipForward className="size-5" />
              </Button>
            </div>

            <div className="flex items-center justify-center gap-3">
              <Button
                variant="secondary"
                onClick={() =>
                  void sendGeneral(GeneralCommandType.VolumeDown, '音量-')
                }
              >
                <Volume2 className="size-4" />
                音量 -
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  void sendGeneral(GeneralCommandType.ToggleMute, '静音切换')
                }
              >
                <VolumeX className="size-4" />
                静音
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  void sendGeneral(GeneralCommandType.VolumeUp, '音量+')
                }
              >
                <Volume2 className="size-4" />
                音量 +
              </Button>
              <Button
                variant="destructive"
                onClick={() => void sendPlaystate(PlaystateCommand.Stop, '停止')}
              >
                <Square className="size-4" />
                停止
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
