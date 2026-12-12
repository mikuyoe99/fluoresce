import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api'
import { getScheduledTaskApi } from '@jellyfin/sdk/lib/utils/api/scheduled-task-api'
import { getSessionApi } from '@jellyfin/sdk/lib/utils/api/session-api'
import { getSystemApi } from '@jellyfin/sdk/lib/utils/api/system-api'
import { getUserApi } from '@jellyfin/sdk/lib/utils/api/user-api'
import {
  Activity,
  CheckCircle2,
  Download,
  FolderCog,
  HardDrive,
  ListChecks,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldAlert,
  Square,
  Users,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { usePreferences } from '@/contexts/PreferencesContext'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'

type AdminTab = 'overview' | 'libraries' | 'users' | 'tasks' | 'downloader'

export function AdminPage() {
  const { api, session } = useAuth()
  const { downloaderConfig, setDownloaderConfig } = usePreferences()
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState<AdminTab>('overview')
  const [actionMsg, setActionMsg] = useState<string | null>(null)
  const [dlTestMsg, setDlTestMsg] = useState<string | null>(null)

  const { data: currentUser, isLoading: loadingUser } = useQuery({
    queryKey: ['admin-current-user', session?.userId],
    enabled: Boolean(api && session?.userId),
    queryFn: async () => {
      const res = await getUserApi(api!).getUserById({
        userId: session!.userId,
      })
      return res.data
    },
  })

  const isAdmin = Boolean(currentUser?.Policy?.IsAdministrator)

  const { data: systemInfo, isLoading: loadingSystem } = useQuery({
    queryKey: ['admin-system-info'],
    enabled: Boolean(api && isAdmin),
    queryFn: async () => {
      const res = await getSystemApi(api!).getSystemInfo()
      return res.data
    },
  })

  const { data: sessions } = useQuery({
    queryKey: ['admin-sessions'],
    enabled: Boolean(api && isAdmin),
    refetchInterval: 8_000,
    queryFn: async () => {
      const res = await getSessionApi(api!).getSessions({
        activeWithinSeconds: 300,
      })
      return res.data || []
    },
  })

  const { data: mediaFolders } = useQuery({
    queryKey: ['admin-media-folders'],
    enabled: Boolean(api && isAdmin && activeTab === 'libraries'),
    queryFn: async () => {
      const res = await getLibraryApi(api!).getMediaFolders()
      return res.data.Items || []
    },
  })

  const { data: users } = useQuery({
    queryKey: ['admin-users'],
    enabled: Boolean(api && isAdmin && activeTab === 'users'),
    queryFn: async () => {
      const res = await getUserApi(api!).getUsers()
      return res.data || []
    },
  })

  const { data: tasks } = useQuery({
    queryKey: ['admin-tasks'],
    enabled: Boolean(api && isAdmin && activeTab === 'tasks'),
    refetchInterval: 4_000,
    queryFn: async () => {
      const res = await getScheduledTaskApi(api!).getTasks({ isHidden: false })
      return res.data || []
    },
  })

  const { data: downloads } = useQuery({
    queryKey: ['admin-downloads', downloaderConfig],
    enabled: Boolean(isAdmin && activeTab === 'downloader' && downloaderConfig.url),
    refetchInterval: 4_000,
    queryFn: async () => {
      const res = await fetch('/api/downloader/list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(downloaderConfig),
      })
      return (await res.json()) as {
        items: Array<{
          id: string
          name: string
          progress: number
          speed: number
          state: string
        }>
        error?: string
      }
    },
  })

  const scanMutation = useMutation({
    mutationFn: async () => {
      await getLibraryApi(api!).refreshLibrary()
    },
    onSuccess: () => {
      setActionMsg('已触发全库媒体扫描，正在后台执行。')
      void queryClient.invalidateQueries({ queryKey: ['admin-tasks'] })
    },
  })

  const restartMutation = useMutation({
    mutationFn: async () => {
      await getSystemApi(api!).restartApplication()
    },
    onSuccess: () => {
      setActionMsg('已发送重启指令，Jellyfin 服务器正在重启。')
    },
  })

  const startTaskMutation = useMutation({
    mutationFn: async (taskId: string) => {
      await getScheduledTaskApi(api!).startTask({ taskId })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-tasks'] })
    },
  })

  const stopTaskMutation = useMutation({
    mutationFn: async (taskId: string) => {
      await getScheduledTaskApi(api!).stopTask({ taskId })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-tasks'] })
    },
  })

  const toggleUserDeletionMutation = useMutation({
    mutationFn: async ({
      userId,
      policy,
      enable,
    }: {
      userId: string
      policy: Record<string, unknown>
      enable: boolean
    }) => {
      await getUserApi(api!).updateUserPolicy({
        userId,
        userPolicy: {
          ...policy,
          EnableContentDeletion: enable,
        } as never,
      })
    },
    onSuccess: (_d, vars) => {
      setActionMsg(
        vars.enable ? '已开启该用户的删除媒体权限！' : '已关闭该用户的删除媒体权限',
      )
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] })
    },
  })

  if (loadingUser) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-48" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Skeleton className="h-32 rounded-xl" />
          <Skeleton className="h-32 rounded-xl" />
          <Skeleton className="h-32 rounded-xl" />
        </div>
      </div>
    )
  }

  if (!isAdmin) {
    return (
      <Card className="mx-auto max-w-lg border-destructive/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <ShieldAlert className="size-5" />
            无后台管理权限
          </CardTitle>
          <CardDescription>
            当前账号（{session?.username}）不是 Jellyfin 管理员，无法访问控制台。
          </CardDescription>
        </CardHeader>
      </Card>
    )
  }

  const tabs: { id: AdminTab; label: string; icon: typeof Server }[] = [
    { id: 'overview', label: '服务器概览', icon: Server },
    { id: 'libraries', label: '媒体库', icon: FolderCog },
    { id: 'users', label: '用户管理', icon: Users },
    { id: 'tasks', label: '计划任务', icon: ListChecks },
    { id: 'downloader', label: '下载器联动', icon: Download },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">后台管理</h1>
          <p className="text-sm text-muted-foreground">
            管理本地 Jellyfin 服务器状态、媒体库扫描、用户与计划任务
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={scanMutation.isPending}
            onClick={() => scanMutation.mutate()}
          >
            {scanMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            扫描全部媒体库
          </Button>
          <Button
            variant="destructive"
            size="sm"
            disabled={restartMutation.isPending}
            onClick={() => {
              if (window.confirm('确认重启本地 Jellyfin 服务器吗？')) {
                restartMutation.mutate()
              }
            }}
          >
            <RotateCcw className="size-4" />
            重启服务器
          </Button>
        </div>
      </div>

      {actionMsg ? (
        <div className="flex items-center justify-between rounded-xl border border-primary/40 bg-primary/10 px-4 py-2.5 text-sm text-foreground">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="size-4 text-primary" />
            {actionMsg}
          </span>
          <button
            type="button"
            className="text-xs text-muted-foreground hover:text-foreground"
            onClick={() => setActionMsg(null)}
          >
            关闭
          </button>
        </div>
      ) : null}

      {/* Tab Bar */}
      <div className="flex flex-wrap gap-2 border-b border-border/70 pb-3">
        {tabs.map((tab) => {
          const Icon = tab.icon
          return (
            <Button
              key={tab.id}
              size="sm"
              variant={activeTab === tab.id ? 'default' : 'ghost'}
              onClick={() => setActiveTab(tab.id)}
              className="gap-2"
            >
              <Icon className="size-4" />
              {tab.label}
            </Button>
          )
        })}
      </div>

      {/* Overview Tab */}
      {activeTab === 'overview' ? (
        <div className="space-y-6">
          {loadingSystem ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Skeleton className="h-32 rounded-xl" />
              <Skeleton className="h-32 rounded-xl" />
              <Skeleton className="h-32 rounded-xl" />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1.5">
                    <Server className="size-4" />
                    服务器信息
                  </CardDescription>
                  <CardTitle className="text-xl">
                    {systemInfo?.ServerName || 'Jellyfin'}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-1 text-xs text-muted-foreground">
                  <p>版本：{systemInfo?.Version || '—'}</p>
                  <p>
                    系统：{systemInfo?.OperatingSystemDisplayName || systemInfo?.OperatingSystem || '—'}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1.5">
                    <HardDrive className="size-4" />
                    本地地址
                  </CardDescription>
                  <CardTitle className="truncate text-lg">
                    {systemInfo?.LocalAddress || session?.serverUrl}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  {systemInfo?.HasPendingRestart ? (
                    <Badge variant="default">有待应用的重启</Badge>
                  ) : (
                    <span>运行状态正常</span>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1.5">
                    <Activity className="size-4" />
                    活跃会话（5 分钟内）
                  </CardDescription>
                  <CardTitle className="text-xl">
                    {sessions?.length ?? 0} 个设备
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  正在播放：
                  {sessions?.filter((s) => Boolean(s.NowPlayingItem)).length ?? 0}
                </CardContent>
              </Card>
            </div>
          )}

          {/* Active Sessions */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">活动设备与播放状态</CardTitle>
              <CardDescription>实时显示当前连接的客户端</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {sessions && sessions.length > 0 ? (
                sessions.map((s) => (
                  <div
                    key={s.Id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 bg-background/40 px-4 py-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-medium">
                        {s.UserName || '未知用户'} · {s.DeviceName || s.Client}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {s.Client} {s.ApplicationVersion} · {s.RemoteEndPoint}
                      </p>
                    </div>
                    {s.NowPlayingItem ? (
                      <Badge className="max-w-xs truncate">
                        正在播放：{s.NowPlayingItem.Name}
                      </Badge>
                    ) : (
                      <Badge variant="secondary">在线空闲</Badge>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">暂无活跃会话</p>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Libraries Tab */}
      {activeTab === 'libraries' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {mediaFolders?.map((folder) => (
            <Card key={folder.Id}>
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-base">
                  <span className="truncate">{folder.Name}</span>
                  {folder.CollectionType ? (
                    <Badge variant="secondary">{folder.CollectionType}</Badge>
                  ) : null}
                </CardTitle>
                <CardDescription className="truncate">
                  {folder.Path || '虚拟媒体库'}
                </CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      ) : null}

      {/* Users Tab */}
      {activeTab === 'users' ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">用户列表</CardTitle>
            <CardDescription>共 {users?.length ?? 0} 位用户</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {users?.map((u) => (
              <div
                key={u.Id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 bg-background/40 px-4 py-3"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{u.Name}</span>
                    {u.Policy?.IsAdministrator ? (
                      <Badge>管理员</Badge>
                    ) : (
                      <Badge variant="secondary">普通用户</Badge>
                    )}
                    {u.Policy?.IsDisabled ? (
                      <Badge variant="outline" className="text-destructive">
                        已禁用
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    上次活动：
                    {u.LastActivityDate
                      ? new Date(u.LastActivityDate).toLocaleString('zh-CN')
                      : '从未登录'}
                  </p>
                </div>

                {u.Id && u.Policy ? (
                  <Button
                    size="sm"
                    variant={
                      u.Policy.EnableContentDeletion ? 'secondary' : 'outline'
                    }
                    disabled={toggleUserDeletionMutation.isPending}
                    onClick={() =>
                      toggleUserDeletionMutation.mutate({
                        userId: u.Id!,
                        policy: u.Policy as unknown as Record<string, unknown>,
                        enable: !u.Policy?.EnableContentDeletion,
                      })
                    }
                  >
                    {u.Policy.EnableContentDeletion
                      ? '允许删除媒体：已开启'
                      : '开启删除媒体权限'}
                  </Button>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* Scheduled Tasks Tab */}
      {activeTab === 'tasks' ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">计划任务</CardTitle>
            <CardDescription>手动触发或停止 Jellyfin 后台任务</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {tasks?.map((task) => {
              const isRunning = task.State === 'Running'
              return (
                <div
                  key={task.Id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 bg-background/40 px-4 py-3"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium">
                        {task.Name}
                      </span>
                      {task.Category ? (
                        <Badge variant="outline">{task.Category}</Badge>
                      ) : null}
                      {isRunning ? (
                        <Badge>
                          运行中{' '}
                          {task.CurrentProgressPercentage != null
                            ? `${Math.round(task.CurrentProgressPercentage)}%`
                            : ''}
                        </Badge>
                      ) : null}
                    </div>
                    {task.Description ? (
                      <p className="truncate text-xs text-muted-foreground">
                        {task.Description}
                      </p>
                    ) : null}
                  </div>

                  {task.Id ? (
                    isRunning ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => stopTaskMutation.mutate(task.Id!)}
                      >
                        <Square className="size-3.5" />
                        停止
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => startTaskMutation.mutate(task.Id!)}
                      >
                        <Play className="size-3.5" />
                        运行
                      </Button>
                    )
                  ) : null}
                </div>
              )
            })}
          </CardContent>
        </Card>
      ) : null}

      {/* Downloader Tab */}
      {activeTab === 'downloader' ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                qBittorrent / Aria2 下载器配置
              </CardTitle>
              <CardDescription>
                配置后可在「刮削与资源中心」一键把磁力链接推送到本地下载队列
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant={
                    downloaderConfig.type === 'qbittorrent'
                      ? 'default'
                      : 'outline'
                  }
                  onClick={() =>
                    setDownloaderConfig({
                      ...downloaderConfig,
                      type: 'qbittorrent',
                    })
                  }
                >
                  qBittorrent WebUI
                </Button>
                <Button
                  size="sm"
                  variant={
                    downloaderConfig.type === 'aria2' ? 'default' : 'outline'
                  }
                  onClick={() =>
                    setDownloaderConfig({
                      ...downloaderConfig,
                      type: 'aria2',
                      url: 'http://127.0.0.1:6800/jsonrpc',
                    })
                  }
                >
                  Aria2 RPC
                </Button>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <Input
                  value={downloaderConfig.url}
                  onChange={(e) =>
                    setDownloaderConfig({
                      ...downloaderConfig,
                      url: e.target.value,
                    })
                  }
                  placeholder="http://127.0.0.1:8080"
                />
                {downloaderConfig.type === 'qbittorrent' ? (
                  <>
                    <Input
                      value={downloaderConfig.username || ''}
                      onChange={(e) =>
                        setDownloaderConfig({
                          ...downloaderConfig,
                          username: e.target.value,
                        })
                      }
                      placeholder="用户名（可选）"
                    />
                    <Input
                      type="password"
                      value={downloaderConfig.password || ''}
                      onChange={(e) =>
                        setDownloaderConfig({
                          ...downloaderConfig,
                          password: e.target.value,
                        })
                      }
                      placeholder="密码（可选）"
                    />
                  </>
                ) : (
                  <Input
                    type="password"
                    value={downloaderConfig.secret || ''}
                    onChange={(e) =>
                      setDownloaderConfig({
                        ...downloaderConfig,
                        secret: e.target.value,
                      })
                    }
                    placeholder="RPC 密钥（可选）"
                  />
                )}
              </div>

              <div className="flex items-center gap-3">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    setDlTestMsg('测试中...')
                    const res = await fetch('/api/downloader/test', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(downloaderConfig),
                    })
                    const d = await res.json()
                    setDlTestMsg(
                      d.ok ? `连接成功：${d.version}` : d.error || '连接失败',
                    )
                  }}
                >
                  测试连接
                </Button>
                {dlTestMsg ? (
                  <span className="text-xs text-muted-foreground">
                    {dlTestMsg}
                  </span>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">实时下载任务</CardTitle>
              <CardDescription>每 4 秒自动刷新下载进度</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {downloads?.error ? (
                <p className="text-xs text-amber-300">{downloads.error}</p>
              ) : null}
              {downloads?.items && downloads.items.length > 0 ? (
                downloads.items.map((d) => (
                  <div
                    key={d.id}
                    className="space-y-1.5 rounded-lg border border-border/60 bg-background/40 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">
                        {d.name}
                      </span>
                      <Badge variant="outline">
                        {d.progress}% · {Math.round(d.speed / 1024)} KB/s
                      </Badge>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full bg-primary transition-all"
                        style={{ width: `${d.progress}%` }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">
                  暂无活动下载任务
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  )
}
