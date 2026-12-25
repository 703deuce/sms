'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Blocks,
  Bot,
  Brain,
  Check,
  Cloud,
  Copy,
  ExternalLink,
  FileCode2,
  FileDiff,
  FolderPlus,
  Gauge,
  GitBranch,
  GitFork,
  Globe,
  Layers,
  Link2,
  ListChecks,
  Lock,
  MessageSquare,
  Plug,
  RefreshCw,
  Rocket,
  Server,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Target,
  Users,
  Webhook,
  Workflow,
  Wrench,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { copyText } from '@/lib/copy'
import { cn } from '@/lib/utils'

export type HubTab = 'skills' | 'agents' | 'review' | 'rules' | 'publish'

export type CodeAgentMode = 'agent' | 'plan' | 'ask' | 'debug' | 'fast'
export type CodePermissionMode = 'ask' | 'auto' | 'readonly'
export type CodeEffortLevel = 'low' | 'medium' | 'high'
export type CodeOutputStyle = 'concise' | 'detailed' | 'walkthrough'

export const CODE_MODELS = [
  { id: 'auto', label: 'Transovo Auto (Cloud)', note: 'Default cloud coding model' },
  { id: 'coder-pro', label: 'Coder Pro', note: 'Deep multi-file edits (Rust backend pending)' },
  { id: 'coder-fast', label: 'Coder Fast', note: 'Quick single-file edits (Rust backend pending)' },
] as const

function BackendPill({ label = 'Rust backend pending' }: { label?: string }) {
  // One quiet note in the sheet header says some tools connect later; cards are not stamped one by one.
  void label
  return null
  return (
    <Badge variant="outline" className="h-5 gap-1 rounded-full border-blue-200/80 bg-blue-50/70 px-2 text-[10px] font-medium text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300">
      <Cloud className="size-2.5" /> {label}
    </Badge>
  )
}

function ConnectedPill({ label = 'Connected' }: { label?: string }) {
  return (
    <Badge variant="outline" className="h-5 gap-1 rounded-full border-emerald-200/80 bg-emerald-50/80 px-2 text-[10px] font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
      <Check className="size-2.5" /> {label}
    </Badge>
  )
}

export function CodeWorkspaceHub({
  open,
  onOpenChange,
  tab,
  onTabChange,
  projectId,
  openFilePath,
  activePreviewUrl,
  onAskAgent,
  projectGoal,
  onProjectGoalChange,
  projectNotes,
  onProjectNotesChange,
  ignoreRules,
  onIgnoreRulesChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  tab: HubTab
  onTabChange: (t: HubTab) => void
  projectId: string
  openFilePath: string | null
  activePreviewUrl: string | null
  onAskAgent: (prompt: string) => void
  projectGoal: string
  onProjectGoalChange: (v: string) => void
  projectNotes: string
  onProjectNotesChange: (v: string) => void
  ignoreRules: string
  onIgnoreRulesChange: (v: string) => void
}) {
  const [copiedLink, setCopiedLink] = useState(false)
  const [interviewBeforeWork, setInterviewBeforeWork] = useState(false)
  const [learnFromCorrections, setLearnFromCorrections] = useState(true)

  const deepLink =
    typeof window !== 'undefined' && projectId
      ? `${window.location.origin}/app/agent-lab/code?p=${encodeURIComponent(projectId)}${openFilePath ? `&file=${encodeURIComponent(openFilePath)}` : ''}`
      : projectId
        ? `/app/agent-lab/code?p=${encodeURIComponent(projectId)}`
        : ''

  const copyDeepLink = async () => {
    if (!deepLink) return
    await copyText(deepLink)
    setCopiedLink(true)
    window.setTimeout(() => setCopiedLink(false), 1800)
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-[min(94vw,44rem)] !max-w-2xl flex-col gap-0 p-0" data-testid="code-workspace-hub">
        <SheetHeader className="border-b border-[#e5edf5] bg-gradient-to-r from-[#f8fafd] via-white to-[#f4f8ff] px-5 py-4 dark:border-border dark:bg-card">
          <div className="flex items-center justify-between gap-2 pr-6">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-8 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-500 text-white shadow-xs">
                <Wrench className="size-4" />
              </span>
              <div>
                <SheetTitle className="text-sm font-semibold text-[#0b1f33] dark:text-foreground">Skills, Connectors &amp; Workspace Tools</SheetTitle>
                <SheetDescription className="text-xs text-slate-500 dark:text-muted-foreground">
                  Every Code capability in one place. Cloud agents run remotely. Some tools connect later, once the Rust backend is wired.
                </SheetDescription>
              </div>
            </div>
          </div>
        </SheetHeader>

        <Tabs value={tab} onValueChange={(v) => onTabChange(v as HubTab)} className="flex min-h-0 flex-1 flex-col gap-0">
          <div className="border-b border-[#e5edf5] bg-[#fbfcfe] px-5 py-2 dark:border-border dark:bg-card">
            <TabsList className="grid h-9 w-full grid-cols-5">
              <TabsTrigger value="skills" className="gap-1.5 text-xs"><Plug className="size-3.5" /> <span className="truncate">Skills</span></TabsTrigger>
              <TabsTrigger value="agents" className="gap-1.5 text-xs"><Bot className="size-3.5" /> <span className="truncate">Agents</span></TabsTrigger>
              <TabsTrigger value="review" className="gap-1.5 text-xs"><ShieldCheck className="size-3.5" /> <span className="truncate">Review</span></TabsTrigger>
              <TabsTrigger value="rules" className="gap-1.5 text-xs"><Brain className="size-3.5" /> <span className="truncate">Rules</span></TabsTrigger>
              <TabsTrigger value="publish" className="gap-1.5 text-xs"><Rocket className="size-3.5" /> <span className="truncate">Publish</span></TabsTrigger>
            </TabsList>
          </div>

          <ScrollArea className="min-h-0 flex-1">
            <div className="p-5">
              {/* 1. SKILLS & CONNECTORS */}
              <TabsContent value="skills" className="mt-0 space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Card className="gap-2 rounded-xl border-[#e5edf5] py-4 shadow-2xs">
                    <CardHeader className="px-4 py-0">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="flex items-center gap-2 text-xs font-semibold"><Sparkles className="size-3.5 text-blue-600" /> Skills Library</CardTitle>
                        <ConnectedPill label="App page" />
                      </div>
                      <CardDescription className="text-[11.5px]">Reusable instructions and workflows already live in AgentLab Skills.</CardDescription>
                    </CardHeader>
                    <CardContent className="px-4 py-0 pt-1">
                      <Button render={<Link href="/app/agent-lab/skills" />} size="sm" variant="outline" className="h-8 w-full justify-between text-xs">Open Skills <ExternalLink className="size-3.5" /></Button>
                    </CardContent>
                  </Card>

                  <Card className="gap-2 rounded-xl border-[#e5edf5] py-4 shadow-2xs">
                    <CardHeader className="px-4 py-0">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="flex items-center gap-2 text-xs font-semibold"><Plug className="size-3.5 text-blue-600" /> MCP Connectors &amp; Integrations</CardTitle>
                        <ConnectedPill label="App page" />
                      </div>
                      <CardDescription className="text-[11.5px]">Connect external tools, MCP servers, and workspace accounts.</CardDescription>
                    </CardHeader>
                    <CardContent className="px-4 py-0 pt-1">
                      <Button render={<Link href="/app/integrations" />} size="sm" variant="outline" className="h-8 w-full justify-between text-xs">Open Connectors <ExternalLink className="size-3.5" /></Button>
                    </CardContent>
                  </Card>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    { icon: Blocks, title: 'Plugins & Marketplace', desc: 'Install community packs of skills, slash commands, and tools.' },
                    { icon: Layers, title: 'MCP Apps', desc: 'Interactive tool UIs rendered directly inside coding chats.' },
                    { icon: Webhook, title: 'Hooks', desc: 'Run automatic checks or formatters before and after agent edits.' },
                    { icon: SlidersHorizontal, title: 'Custom Modes', desc: 'Define reusable coding personas with custom tool permissions.' },
                    { icon: Sparkles, title: 'Canvases & Generated Widgets', desc: 'Interactive diagrams, tables, and live widgets inside responses.' },
                  ].map((item) => {
                    const Icon = item.icon
                    return (
                      <Card key={item.title} className="gap-2 rounded-xl border-[#e5edf5] bg-[#fbfcfe] py-3.5 shadow-none dark:border-border dark:bg-card">
                        <CardHeader className="px-4 py-0">
                          <div className="flex items-center justify-between gap-2">
                            <CardTitle className="flex items-center gap-2 text-xs font-semibold"><Icon className="size-3.5 text-blue-600" /> {item.title}</CardTitle>
                            <BackendPill />
                          </div>
                          <CardDescription className="text-[11.5px]">{item.desc}</CardDescription>
                        </CardHeader>
                      </Card>
                    )
                  })}
                </div>
              </TabsContent>

              {/* 2. AGENTS & WORKFLOWS */}
              <TabsContent value="agents" className="mt-0 space-y-4">
                <div className="rounded-xl border border-blue-200/70 bg-gradient-to-r from-blue-50/80 to-indigo-50/50 px-4 py-3 text-xs text-slate-700 dark:border-blue-500/20 dark:from-blue-500/10 dark:to-indigo-500/10 dark:text-foreground">
                  <div className="flex items-center gap-2 font-semibold text-blue-900 dark:text-blue-200">
                    <Cloud className="size-4 text-blue-600" /> All Transovo coding agents run in the cloud
                  </div>
                  <p className="mt-1 text-[11.5px] text-slate-600 dark:text-muted-foreground">
                    No local runtime switch needed — your projects, terminal, and preview stay synchronized in the cloud workspace.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Card className="gap-2 rounded-xl border-[#e5edf5] py-4 shadow-2xs">
                    <CardHeader className="px-4 py-0">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="flex items-center gap-2 text-xs font-semibold"><Workflow className="size-3.5 text-blue-600" /> Scheduled Tasks &amp; Automations</CardTitle>
                        <ConnectedPill label="App page" />
                      </div>
                      <CardDescription className="text-[11.5px]">Run recurring coding tasks, digests, and automated checks.</CardDescription>
                    </CardHeader>
                    <CardContent className="px-4 py-0 pt-1">
                      <Button render={<Link href="/app/agent-lab/automations" />} size="sm" variant="outline" className="h-8 w-full justify-between text-xs">Open Automations <ExternalLink className="size-3.5" /></Button>
                    </CardContent>
                  </Card>

                  <Card className="gap-2 rounded-xl border-[#e5edf5] py-4 shadow-2xs">
                    <CardHeader className="px-4 py-0">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="flex items-center gap-2 text-xs font-semibold"><Users className="size-3.5 text-blue-600" /> Agent Team</CardTitle>
                        <ConnectedPill label="App page" />
                      </div>
                      <CardDescription className="text-[11.5px]">Manage specialized agents across your workspace.</CardDescription>
                    </CardHeader>
                    <CardContent className="px-4 py-0 pt-1">
                      <Button render={<Link href="/app/agent-lab/team" />} size="sm" variant="outline" className="h-8 w-full justify-between text-xs">Open Agent Team <ExternalLink className="size-3.5" /></Button>
                    </CardContent>
                  </Card>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    { icon: Bot, title: 'Subagents', desc: 'Spawn focused helper agents for research, tests, or refactors.' },
                    { icon: Users, title: 'Agent Teams / Swarm', desc: 'Coordinate multiple cloud agents editing different modules in parallel.' },
                    { icon: Workflow, title: 'Dynamic Workflows', desc: 'Multi-step pipelines with checkpoints and verification gates.' },
                    { icon: Cloud, title: 'Background Sessions & Agent View', desc: 'Monitor long-running cloud sessions in the background.' },
                    { icon: MessageSquare, title: 'Messages Between Sessions', desc: 'Pass outputs or handoffs from one coding session to another.' },
                    { icon: Sparkles, title: 'Suggested Separate Task', desc: 'Detect unrelated work and offer to spin it into a clean session.' },
                  ].map((item) => {
                    const Icon = item.icon
                    return (
                      <Card key={item.title} className="gap-2 rounded-xl border-[#e5edf5] bg-[#fbfcfe] py-3.5 shadow-none dark:border-border dark:bg-card">
                        <CardHeader className="px-4 py-0">
                          <div className="flex items-center justify-between gap-2">
                            <CardTitle className="flex items-center gap-2 text-xs font-semibold"><Icon className="size-3.5 text-blue-600" /> {item.title}</CardTitle>
                            <BackendPill />
                          </div>
                          <CardDescription className="text-[11.5px]">{item.desc}</CardDescription>
                        </CardHeader>
                      </Card>
                    )
                  })}
                </div>
              </TabsContent>

              {/* 3. REVIEW & SECURITY */}
              <TabsContent value="review" className="mt-0 space-y-4">
                <Card className="gap-2 rounded-xl border-[#e5edf5] py-4 shadow-2xs">
                  <CardHeader className="px-4 py-0">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="flex items-center gap-2 text-xs font-semibold"><Target className="size-3.5 text-blue-600" /> Session Goal &amp; Pre-Work Interview</CardTitle>
                      <Badge variant="secondary" className="h-5 text-[10px]">Saved locally</Badge>
                    </div>
                    <CardDescription className="text-[11.5px]">Set a persistent target for this project. Automatic goal enforcement connects later.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 px-4 py-0 pt-2">
                    <Input
                      value={projectGoal}
                      onChange={(e) => onProjectGoalChange(e.target.value)}
                      placeholder="e.g. Ship responsive checkout flow with full test coverage…"
                      className="h-8 text-xs"
                    />
                    <div className="flex items-center justify-between rounded-lg border border-[#e5edf5] bg-[#fbfcfe] px-3 py-2">
                      <div>
                        <p className="text-xs font-medium text-slate-800 dark:text-foreground">Interview before work</p>
                        <p className="text-[11px] text-slate-500">Ask clarifying questions before editing files. Connects later.</p>
                      </div>
                      <Switch checked={interviewBeforeWork} onCheckedChange={setInterviewBeforeWork} aria-label="Interview before work" />
                    </div>
                  </CardContent>
                </Card>

                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    {
                      icon: ShieldCheck,
                      title: 'Code Review of Changes',
                      desc: 'Review current diffs for bugs, edge cases, and regressions.',
                      prompt: 'Review all current project changes for bugs, edge cases, and clean TypeScript types. Summarize findings by severity.',
                    },
                    {
                      icon: ShieldAlert,
                      title: 'Security Review',
                      desc: 'Audit auth, input validation, XSS/CSRF, and secret handling.',
                      prompt: 'Run a focused security review on the current project files (auth, input validation, secrets, injection risks) and report findings.',
                    },
                    {
                      icon: Users,
                      title: 'Deep Multi-Agent Review',
                      desc: 'Cross-check architecture, performance, and tests across reviewers.',
                      prompt: null,
                    },
                    {
                      icon: FileDiff,
                      title: 'Review Findings Card',
                      desc: 'Structured severity cards with one-click fixes per finding.',
                      prompt: null,
                    },
                  ].map((item) => {
                    const Icon = item.icon
                    return (
                      <Card key={item.title} className="gap-2 rounded-xl border-[#e5edf5] py-3.5 shadow-2xs">
                        <CardHeader className="px-4 py-0">
                          <div className="flex items-center justify-between gap-2">
                            <CardTitle className="flex items-center gap-2 text-xs font-semibold"><Icon className="size-3.5 text-blue-600" /> {item.title}</CardTitle>
                            {item.prompt ? <ConnectedPill label="Via agent" /> : <BackendPill />}
                          </div>
                          <CardDescription className="text-[11.5px]">{item.desc}</CardDescription>
                        </CardHeader>
                        {item.prompt ? (
                          <CardContent className="px-4 py-0 pt-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 w-full text-xs"
                              onClick={() => {
                                onAskAgent(item.prompt!)
                                onOpenChange(false)
                              }}
                            >
                              Queue review prompt in chat
                            </Button>
                          </CardContent>
                        ) : null}
                      </Card>
                    )
                  })}
                </div>

                <Button render={<Link href="/app/agent-lab/security" />} size="sm" variant="outline" className="h-8 w-full justify-between text-xs">Open Transovo Security Dashboard <ExternalLink className="size-3.5" /></Button>
              </TabsContent>

              {/* 4. RULES & WORKSPACE */}
              <TabsContent value="rules" className="mt-0 space-y-4">
                <Card className="gap-2 rounded-xl border-[#e5edf5] py-4 shadow-2xs">
                  <CardHeader className="px-4 py-0">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="flex items-center gap-2 text-xs font-semibold"><Brain className="size-3.5 text-blue-600" /> Project Instructions &amp; Memory</CardTitle>
                      <BackendPill label="Local draft · Rust sync pending" />
                    </div>
                    <CardDescription className="text-[11.5px]">Coding rules, architecture notes, and conventions for this project.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 px-4 py-0 pt-2">
                    <Textarea
                      value={projectNotes}
                      onChange={(e) => onProjectNotesChange(e.target.value)}
                      rows={3}
                      placeholder="e.g. Always use shadcn/ui components, TypeScript strict mode, and never modify backend routes…"
                      className="text-xs"
                    />
                    <div className="flex items-center justify-between rounded-lg border border-[#e5edf5] bg-[#fbfcfe] px-3 py-2">
                      <div>
                        <p className="text-xs font-medium text-slate-800 dark:text-foreground">Learn from corrections</p>
                        <p className="text-[11px] text-slate-500">Save repeated fixes into project memory. Connects later.</p>
                      </div>
                      <Switch checked={learnFromCorrections} onCheckedChange={setLearnFromCorrections} aria-label="Learn from corrections" />
                    </div>
                  </CardContent>
                </Card>

                <Card className="gap-2 rounded-xl border-[#e5edf5] py-4 shadow-2xs">
                  <CardHeader className="px-4 py-0">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="flex items-center gap-2 text-xs font-semibold"><Lock className="size-3.5 text-blue-600" /> Ignore Files (.gitignore / .codeignore)</CardTitle>
                      <BackendPill label="Local draft · Rust sync pending" />
                    </div>
                  </CardHeader>
                  <CardContent className="px-4 py-0 pt-2">
                    <Textarea
                      value={ignoreRules}
                      onChange={(e) => onIgnoreRulesChange(e.target.value)}
                      rows={3}
                      placeholder="node_modules/
.env*
dist/"
                      className="font-mono text-xs"
                    />
                  </CardContent>
                </Card>

                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    { icon: GitFork, title: 'Git Worktrees', desc: 'Isolate parallel branches in separate worktrees without stashing.' },
                    { icon: Server, title: 'SSH Sessions', desc: 'Attach a cloud coding session to a remote host over SSH.' },
                    { icon: FolderPlus, title: 'Add Folders to Session', desc: 'Mount additional repositories or shared packages into context.' },
                    { icon: Layers, title: 'Long-Running Coordinator', desc: 'Keep a persistent coordinator project across multi-day builds.' },
                  ].map((item) => {
                    const Icon = item.icon
                    return (
                      <Card key={item.title} className="gap-2 rounded-xl border-[#e5edf5] bg-[#fbfcfe] py-3.5 shadow-none dark:border-border dark:bg-card">
                        <CardHeader className="px-4 py-0">
                          <div className="flex items-center justify-between gap-2">
                            <CardTitle className="flex items-center gap-2 text-xs font-semibold"><Icon className="size-3.5 text-blue-600" /> {item.title}</CardTitle>
                            <BackendPill />
                          </div>
                          <CardDescription className="text-[11.5px]">{item.desc}</CardDescription>
                        </CardHeader>
                      </Card>
                    )
                  })}
                </div>
              </TabsContent>

              {/* 5. PUBLISH & SHARE */}
              <TabsContent value="publish" className="mt-0 space-y-4">
                <Card className="gap-2 rounded-xl border-[#e5edf5] py-4 shadow-2xs">
                  <CardHeader className="px-4 py-0">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="flex items-center gap-2 text-xs font-semibold"><Link2 className="size-3.5 text-blue-600" /> Deep Link to Project &amp; File</CardTitle>
                      <ConnectedPill label="Ready" />
                    </div>
                    <CardDescription className="text-[11.5px]">Jump straight back to this project and open file from any tab or bookmark.</CardDescription>
                  </CardHeader>
                  <CardContent className="flex items-center gap-2 px-4 py-0 pt-2">
                    <Input readOnly value={deepLink || 'Open a project to generate a deep link'} className="h-8 font-mono text-[11px]" />
                    <Button size="sm" variant="outline" className="h-8 shrink-0 gap-1.5 text-xs" disabled={!deepLink} onClick={() => void copyDeepLink()}>
                      {copiedLink ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                      {copiedLink ? 'Copied' : 'Copy'}
                    </Button>
                  </CardContent>
                </Card>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Card className="gap-2 rounded-xl border-[#e5edf5] py-3.5 shadow-2xs">
                    <CardHeader className="px-4 py-0">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="flex items-center gap-2 text-xs font-semibold"><Rocket className="size-3.5 text-blue-600" /> Publish Live App</CardTitle>
                        {activePreviewUrl ? <ConnectedPill label="Preview live" /> : <BackendPill />}
                      </div>
                      <CardDescription className="text-[11.5px]">Deploy this project to a live URL with one click.</CardDescription>
                    </CardHeader>
                    {activePreviewUrl ? (
                      <CardContent className="px-4 py-0 pt-1">
                        <Button render={<a href={activePreviewUrl} target="_blank" rel="noreferrer" />} size="sm" variant="outline" className="h-7 w-full justify-between text-xs">Open Preview URL <ExternalLink className="size-3.5" /></Button>
                      </CardContent>
                    ) : null}
                  </Card>

                  {[
                    { icon: Globe, title: 'Share Session & Artifact Page', desc: 'Generate a read-only link or interactive artifact page for teammates.' },
                    { icon: MessageSquare, title: 'Start from Slack, Linear, GitHub, Teams', desc: 'Trigger cloud coding runs directly from tickets or threads.' },
                    { icon: Smartphone, title: 'Remote Control from Phone', desc: 'Approve plans and monitor builds from your phone in real time.' },
                  ].map((item) => {
                    const Icon = item.icon
                    return (
                      <Card key={item.title} className="gap-2 rounded-xl border-[#e5edf5] bg-[#fbfcfe] py-3.5 shadow-none dark:border-border dark:bg-card">
                        <CardHeader className="px-4 py-0">
                          <div className="flex items-center justify-between gap-2">
                            <CardTitle className="flex items-center gap-2 text-xs font-semibold"><Icon className="size-3.5 text-blue-600" /> {item.title}</CardTitle>
                            <BackendPill />
                          </div>
                          <CardDescription className="text-[11.5px]">{item.desc}</CardDescription>
                        </CardHeader>
                      </Card>
                    )
                  })}
                </div>
              </TabsContent>
            </div>
          </ScrollArea>
        </Tabs>
      </SheetContent>
    </Sheet>
  )
}

/** Overview panel: one dashboard of changes, artifacts, plan progress, walkthrough, and PRs. */
export function CodeOverviewPanel({
  title,
  fileCount,
  pendingFiles,
  planSteps,
  activityCount,
  activePreviewUrl,
  ghBranch,
  ghUser,
  onOpenFiles,
  onOpenChanges,
  onOpenPreview,
  onOpenGitHub,
  onOpenHub,
}: {
  title: string
  fileCount: number
  pendingFiles: { path: string; seq: number; index: number }[]
  planSteps: { text: string; status: string }[]
  activityCount: number
  activePreviewUrl: string | null
  ghBranch: string | null
  ghUser: string | null
  onOpenFiles: () => void
  onOpenChanges: () => void
  onOpenPreview: () => void
  onOpenGitHub: () => void
  onOpenHub: (t: HubTab) => void
}) {
  const doneSteps = planSteps.filter((s) => s.status === 'done').length
  return (
    <ScrollArea className="h-full bg-gradient-to-b from-[#f5f8ff] via-[#f9fbff] to-[#f2f6fe] dark:bg-none dark:bg-background" data-testid="code-overview-panel">
      <div className="mx-auto max-w-4xl space-y-2.5 p-3 max-md:space-y-2 max-md:p-2">
        <div className="overflow-hidden rounded-xl border border-blue-200/75 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_28px_-16px_rgba(37,99,235,0.28)] dark:border-border dark:bg-card">
          <div className="bg-gradient-to-r from-[#2563EB]/12 via-[#4F46E5]/10 to-[#06B6D4]/14 px-3.5 py-2.5 max-md:px-3 max-md:py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-white uppercase shadow-[0_2px_8px_-2px_rgba(37,99,235,0.55)]">
                Session Overview
              </span>
              <Badge variant="outline" className="gap-1 rounded-full border-blue-200/80 bg-white/90 px-2 py-0.5 text-[10.5px] font-medium text-blue-800">
                <GitBranch className="size-2.5 text-blue-600" /> {ghBranch || 'main'}
              </Badge>
            </div>
            <h2 className="mt-2 text-[15px] font-semibold tracking-tight text-[#0b1f33] dark:text-foreground">{title}</h2>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-600">All changes, artifacts, verification steps, and pull requests in one view.</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 border-t border-blue-100/80 bg-white px-3.5 py-2 max-md:px-3">
            <Badge variant="outline" className="gap-1.5 rounded-full border-blue-100 bg-blue-50/60 px-2.5 py-0.5 text-[11px] font-medium text-blue-700">
              <Cloud className="size-3 text-blue-600" /> Cloud agent
            </Badge>
            <span className="text-[11px] text-slate-400">·</span>
            <span className="text-[11px] font-medium text-slate-500">{activityCount} steps</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Card className="gap-1 rounded-xl border-blue-100/90 bg-white/95 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03),0_8px_18px_-14px_rgba(37,99,235,0.22)]">
            <CardHeader className="px-3.5 py-0">
              <CardDescription className="text-[10.5px] font-medium text-slate-500">Project Files</CardDescription>
              <CardTitle className="text-xl font-bold tracking-tight tabular-nums text-[#0b1f33] dark:text-foreground">{fileCount}</CardTitle>
            </CardHeader>
            <CardContent className="px-3.5 py-0 pt-0.5">
              <Button size="xs" variant="link" className="h-auto px-0 text-[11.5px] font-medium text-blue-600 hover:text-blue-700" onClick={onOpenFiles}>Browse files →</Button>
            </CardContent>
          </Card>

          <Card className="gap-1 rounded-xl border-blue-100/90 bg-white/95 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03),0_8px_18px_-14px_rgba(37,99,235,0.22)]">
            <CardHeader className="px-3.5 py-0">
              <CardDescription className="text-[10.5px] font-medium text-slate-500">Pending Changes</CardDescription>
              <CardTitle className="text-xl font-bold tracking-tight tabular-nums text-[#0b1f33] dark:text-foreground">{pendingFiles.length}</CardTitle>
            </CardHeader>
            <CardContent className="px-3.5 py-0 pt-0.5">
              <Button size="xs" variant="link" className="h-auto px-0 text-[11.5px] font-medium text-blue-600 hover:text-blue-700" onClick={onOpenChanges}>Review diffs →</Button>
            </CardContent>
          </Card>

          <Card className="gap-1 rounded-xl border-blue-100/90 bg-white/95 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03),0_8px_18px_-14px_rgba(37,99,235,0.22)]">
            <CardHeader className="px-3.5 py-0">
              <CardDescription className="text-[10.5px] font-medium text-slate-500">Plan Progress</CardDescription>
              <CardTitle className="text-lg font-bold tracking-tight tabular-nums text-[#0b1f33] dark:text-foreground">
                {planSteps.length ? `${doneSteps}/${planSteps.length}` : '0 steps'}
              </CardTitle>
            </CardHeader>
            <CardContent className="px-3.5 py-0 pt-0.5">
              <span className="text-[11px] text-slate-500">{activityCount} recorded</span>
            </CardContent>
          </Card>

          <Card className="gap-1 rounded-xl border-blue-100/90 bg-white/95 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03),0_8px_18px_-14px_rgba(37,99,235,0.22)]">
            <CardHeader className="px-3.5 py-0">
              <CardDescription className="text-[10.5px] font-medium text-slate-500">Preview &amp; GitHub</CardDescription>
              <CardTitle className="text-[13.5px] font-semibold tracking-tight text-[#0b1f33] dark:text-foreground">
                {activePreviewUrl ? 'Running' : 'No preview yet'}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex gap-2.5 px-3.5 py-0 pt-0.5">
              <Button size="xs" variant="link" className="h-auto px-0 text-[11.5px] font-medium text-blue-600 hover:text-blue-700" onClick={onOpenPreview}>Preview</Button>
              <Button size="xs" variant="link" className="h-auto px-0 text-[11.5px] font-medium text-blue-600 hover:text-blue-700" onClick={onOpenGitHub}>{ghUser ? 'Push / PR' : 'GitHub'}</Button>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 gap-2">
          <Card className="gap-1.5 rounded-xl border-blue-100/90 bg-white/95 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03),0_8px_18px_-14px_rgba(37,99,235,0.2)]">
            <CardHeader className="px-3.5 py-0">
              <CardTitle className="flex items-center gap-2 text-xs font-semibold text-[#0b1f33]">
                <span className="inline-flex size-5 items-center justify-center rounded-md bg-blue-50 text-blue-600 ring-1 ring-blue-100"><FileDiff className="size-3" /></span>
                Files Changed This Session
              </CardTitle>
            </CardHeader>
            <CardContent className="px-3.5 py-0 pt-1">
              {pendingFiles.length === 0 ? (
                <p className="text-[11.5px] text-slate-500">No unreviewed diffs right now.</p>
              ) : (
                <ul className="space-y-1.5">
                  {pendingFiles.slice(0, 8).map((f) => (
                    <li key={`${f.seq}-${f.index}`} className="flex items-center justify-between rounded-xl border border-blue-100 bg-[#f7faff] px-2.5 py-1.5 text-xs">
                      <span className="truncate font-mono text-[11.5px]">{f.path.replace(/^out\//, '')}</span>
                      <Badge variant="secondary" className="h-4 rounded-full bg-blue-100/80 text-[10px] text-blue-800">Review</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card className="gap-2 rounded-xl border-blue-100/90 bg-white/95 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03),0_8px_18px_-14px_rgba(37,99,235,0.2)]">
            <CardHeader className="px-3.5 py-0">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-xs font-semibold text-[#0b1f33]">
                  <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-[#2563EB] to-[#06B6D4] text-white"><Bot className="size-3" /></span>
                  <span>Subagents, artifacts &amp; PRs</span>
                </CardTitle>
                <BackendPill />
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5 px-3.5 py-0 pt-1 text-[11.5px] leading-relaxed text-slate-600">
              <p>Subagent runs, generated canvases, and live GitHub PR CI checks appear here once connected to the Rust backend.</p>
              <div className="flex flex-wrap gap-1.5">
                <Button size="xs" variant="outline" className="h-7 rounded-full border-blue-200/80 bg-gradient-to-b from-white to-blue-50/50 px-2.5 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:text-blue-700" onClick={() => onOpenHub('agents')}>Agents &amp; Workflows</Button>
                <Button size="xs" variant="outline" className="h-7 rounded-full border-blue-200/80 bg-gradient-to-b from-white to-blue-50/50 px-2.5 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:text-blue-700" onClick={() => onOpenHub('review')}>Review &amp; Security</Button>
                <Button size="xs" variant="outline" className="h-7 rounded-full border-blue-200/80 bg-gradient-to-b from-white to-blue-50/50 px-2.5 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:text-blue-700" onClick={() => onOpenHub('skills')}>Skills &amp; Connectors</Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </ScrollArea>
  )
}

/** Built-in browser pane for docs and external sites alongside the chat. */
export function CodeBuiltInBrowser({ defaultUrl }: { defaultUrl?: string | null }) {
  const [urlInput, setUrlInput] = useState(defaultUrl || 'https://ui.shadcn.com/docs')
  const [activeUrl, setActiveUrl] = useState(defaultUrl || 'https://ui.shadcn.com/docs')
  const [history, setHistory] = useState<string[]>([defaultUrl || 'https://ui.shadcn.com/docs'])
  const [idx, setIdx] = useState(0)
  const [frameKey, setFrameKey] = useState(0)
  // The app's Content Security Policy only allows frames from this origin and *.sites.transovo.ai.
  // Any other site is blocked by the browser and would show a grey broken-page icon, so show an empty state instead.
  const frameAllowed = (() => {
    try {
      const u = new URL(activeUrl, typeof window !== 'undefined' ? window.location.origin : 'http://localhost')
      if (typeof window !== 'undefined' && u.origin === window.location.origin) return true
      return u.protocol === 'https:' && (u.hostname === 'sites.transovo.ai' || u.hostname.endsWith('.sites.transovo.ai'))
    } catch {
      return false
    }
  })()
  let activeHost = activeUrl
  try { activeHost = new URL(activeUrl).hostname.replace(/^www\./, '') } catch {}

  const navigate = (raw: string) => {
    const trimmed = raw.trim()
    if (!trimmed) return
    const next = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    const sliced = history.slice(0, idx + 1)
    setHistory([...sliced, next])
    setIdx(sliced.length)
    setUrlInput(next)
    setActiveUrl(next)
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-white dark:bg-card" data-testid="code-builtin-browser">
      {/* Phone: toolbar + quick links fill the short pane, so the page frame starts below the fold instead of showing as a thin strip. */}
      <div className="flex shrink-0 flex-col max-md:min-h-full">
      <div className="hidden shrink-0 flex-col gap-1.5 border-b border-[#e5edf5] bg-gradient-to-b from-[#fbfdff] to-[#f6f9fd] px-2.5 py-2 md:flex dark:border-border dark:from-card dark:to-card" data-testid="code-browser-toolbar-desktop">
        <form
          className="flex min-w-0 items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault()
            navigate(urlInput)
          }}
        >
          <div className="relative min-w-0 flex-1">
            <Globe className="pointer-events-none absolute top-1/2 left-2 size-3 -translate-y-1/2 text-slate-400" />
            <Input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://docs.example.com"
              aria-label="Browser URL"
              title={urlInput}
              className="h-7 w-full min-w-0 rounded-lg border-[#dbe5f3] bg-white pl-6.5 text-xs shadow-none"
            />
          </div>
          <Button type="submit" size="xs" variant="secondary" className="h-7 shrink-0 px-2 text-xs">Go</Button>
        </form>
        <div className="flex items-center gap-0.5">
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="Back"
            title="Back"
            disabled={idx <= 0}
            onClick={() => {
              const next = idx - 1
              setIdx(next)
              setActiveUrl(history[next])
              setUrlInput(history[next])
            }}
          >
            <ArrowLeft className="size-3.5" />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="Forward"
            title="Forward"
            disabled={idx >= history.length - 1}
            onClick={() => {
              const next = idx + 1
              setIdx(next)
              setActiveUrl(history[next])
              setUrlInput(history[next])
            }}
          >
            <ArrowRight className="size-3.5" />
          </Button>
          <Button size="icon-xs" variant="ghost" aria-label="Reload" title="Reload" onClick={() => setFrameKey((k) => k + 1)}>
            <RefreshCw className="size-3.5" />
          </Button>
          <Button render={<a href={activeUrl} target="_blank" rel="noreferrer" />} size="xs" variant="outline" aria-label="Open tab" title="Open in a new tab" className="ml-auto h-6 gap-1 rounded-lg border-[#dbe5f3] bg-white px-2 text-[11px]">
            Open tab <ExternalLink className="size-3" />
          </Button>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-[#e5edf5] bg-[#fbfcfe] px-3 py-2 max-md:flex-nowrap max-md:px-2 max-md:py-1.5 md:hidden dark:border-border dark:bg-card">
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="Back"
          disabled={idx <= 0}
          onClick={() => {
            const next = idx - 1
            setIdx(next)
            setActiveUrl(history[next])
            setUrlInput(history[next])
          }}
        >
          <ArrowLeft className="size-3.5" />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="Forward"
          disabled={idx >= history.length - 1}
          onClick={() => {
            const next = idx + 1
            setIdx(next)
            setActiveUrl(history[next])
            setUrlInput(history[next])
          }}
        >
          <ArrowRight className="size-3.5" />
        </Button>
        <Button size="icon-xs" variant="ghost" aria-label="Reload" onClick={() => setFrameKey((k) => k + 1)}>
          <RefreshCw className="size-3.5" />
        </Button>
        <form
          className="flex min-w-[12rem] flex-1 items-center gap-1.5 max-md:min-w-0"
          onSubmit={(e) => {
            e.preventDefault()
            navigate(urlInput)
          }}
        >
          <Input
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://docs.example.com"
            aria-label="Browser URL"
            className="h-7 flex-1 rounded-lg bg-white text-xs"
          />
          <Button type="submit" size="xs" variant="secondary" className="h-7 px-2.5 text-xs">Go</Button>
        </form>
        <Button render={<a href={activeUrl} target="_blank" rel="noreferrer" />} size="xs" variant="outline" className="h-7 gap-1 px-2 text-xs max-md:px-1.5"><span className="max-md:hidden">Open tab</span><span className="md:hidden">Open</span> <ExternalLink className="size-3" /></Button>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-[#e5edf5] bg-white px-3 py-1 text-[11px] max-md:px-2 md:hidden dark:border-border dark:bg-card">
        <span className="text-slate-400">Quick links:</span>
        {[
          { label: 'shadcn/ui', url: 'https://ui.shadcn.com/docs' },
          { label: 'Next.js Docs', url: 'https://nextjs.org/docs' },
          { label: 'MDN Web Docs', url: 'https://developer.mozilla.org' },
          ...(defaultUrl ? [{ label: 'App Preview', url: defaultUrl }] : []),
        ].map((b) => (
          <Button key={b.label} size="xs" variant="ghost" className="h-6 px-2 text-[11px] text-slate-600" onClick={() => navigate(b.url)}>
            {b.label}
          </Button>
        ))}
        <span className="ml-auto text-[10.5px] text-slate-400">Sites that block framing open via “Open tab”.</span>
      </div>
      <div className="hidden shrink-0 flex-col gap-1.5 border-b border-[#e5edf5] bg-white px-2.5 py-2 md:flex dark:border-border dark:bg-card" data-testid="code-browser-quicklinks-desktop">
        <span className="text-[10.5px] font-medium tracking-wide text-slate-400 uppercase">Quick links</span>
        <div className="flex flex-wrap gap-1.5">
          {[
            { label: 'shadcn/ui', url: 'https://ui.shadcn.com/docs' },
            { label: 'Next.js Docs', url: 'https://nextjs.org/docs' },
            { label: 'MDN Web Docs', url: 'https://developer.mozilla.org' },
            ...(defaultUrl ? [{ label: 'App Preview', url: defaultUrl }] : []),
          ].map((b) => (
            <Button key={b.label} size="xs" variant="outline" className="h-6 rounded-full border-[#dbe5f3] bg-white px-2.5 text-[11px] font-normal text-slate-600 hover:border-blue-300 hover:text-blue-700" onClick={() => navigate(b.url)}>
              {b.label}
            </Button>
          ))}
        </div>
      </div>
      <div className="hidden max-md:block max-md:min-h-0 max-md:flex-1 max-md:bg-gradient-to-b max-md:from-white max-md:to-[#f6f9fc]" aria-hidden />
      </div>
      {frameAllowed ? (
      <iframe
        key={`${activeUrl}-${frameKey}`}
        src={activeUrl}
        title="Built-in browser"
        className="min-h-0 w-full flex-1 border-0 bg-white max-md:min-h-[12rem] max-md:shrink-0"
        sandbox="allow-same-origin allow-scripts allow-forms allow-popups"
      />
      ) : (
        <div className="flex min-h-0 flex-1 items-center justify-center bg-[radial-gradient(ellipse_80%_55%_at_50%_20%,rgba(37,99,235,0.08),transparent_70%),radial-gradient(rgba(37,99,235,0.1)_1px,transparent_1px)] bg-[#f9fbff] p-3 [background-size:100%_100%,18px_18px] max-md:hidden" data-testid="code-browser-blocked">
          <div className="flex w-full max-w-[14.5rem] flex-col items-center overflow-hidden rounded-xl border border-blue-200/75 bg-white/95 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04),0_16px_34px_-18px_rgba(37,99,235,0.28)] dark:border-border dark:bg-card">
            <div className="h-1 w-full bg-gradient-to-r from-[#2563EB] via-[#4F46E5] to-[#06B6D4]" />
            <div className="flex flex-col items-center px-4 py-4">
              <span className="mb-2 inline-flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#2563EB] via-[#1D4ED8] to-[#06B6D4] text-white shadow-[0_8px_20px_-6px_rgba(37,99,235,0.55)]">
                <Globe className="size-4" />
              </span>
              <p className="text-[13px] font-semibold tracking-tight text-[#0b1f33] dark:text-foreground">Opens in a new tab</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500"><span className="font-medium text-slate-700">{activeHost}</span> can’t be shown inside Code. Open it in a new tab to view it.</p>
              <Button render={<a href={activeUrl} target="_blank" rel="noreferrer" />} size="sm" className="mt-3.5 h-8 gap-1.5 rounded-full bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] px-3.5 text-xs font-medium text-white shadow-[0_4px_14px_-2px_rgba(37,99,235,0.45),inset_0_1px_0_rgba(255,255,255,0.22)] hover:from-[#1D4ED8] hover:to-[#1E40AF]">
                Open tab <ExternalLink className="size-3" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** Split view of a second session side by side. */
export function CodeSplitSessionPane({
  projects,
  currentProjectId,
  onFocusProject,
  onClose,
}: {
  projects: { id: string; label: string }[]
  currentProjectId: string
  onFocusProject: (id: string) => void
  onClose: () => void
}) {
  const candidates = projects.filter((p) => p.id !== currentProjectId)
  const [secondId, setSecondId] = useState<string>(candidates[0]?.id ?? '')
  const [messages, setMessages] = useState<{ id: string; role: string; text: string }[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!secondId && candidates[0]?.id) setSecondId(candidates[0].id)
  }, [candidates, secondId])

  useEffect(() => {
    if (!secondId) return
    let alive = true
    setLoading(true)
    fetch(`/api/agent-lab/conversations/${encodeURIComponent(secondId)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!alive) return
        const raw = Array.isArray(data?.items) ? data.items : Array.isArray(data?.messages) ? data.messages : []
        const mapped = raw
          .filter((it: Record<string, unknown>) => typeof it?.text === 'string' && (it.text as string).trim())
          .slice(-20)
          .map((it: Record<string, unknown>, i: number) => ({
            id: String(it.id || i),
            role: String(it.role || it.type || 'assistant'),
            text: String(it.text),
          }))
        setMessages(mapped)
      })
      .catch(() => {
        if (alive) setMessages([])
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [secondId])

  return (
    <div className="flex h-full min-h-0 flex-col border-l border-[#e5edf5] bg-[#fbfcfe] dark:border-border dark:bg-card" data-testid="code-split-session">
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-[#e5edf5] bg-white px-3 dark:border-border dark:bg-card">
        <span className="text-[11px] font-semibold text-slate-600 uppercase">Split Session</span>
        <div className="flex items-center gap-1.5">
          {candidates.length > 0 ? (
            <Select value={secondId} onValueChange={(v) => v && setSecondId(v)}>
              <SelectTrigger className="h-7 max-w-[10rem] text-xs">
                <SelectValue placeholder="Pick session" />
              </SelectTrigger>
              <SelectContent>
                {candidates.map((p) => (
                  <SelectItem key={p.id} value={p.id} className="text-xs">{p.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          {secondId ? (
            <Button size="xs" variant="outline" className="h-7 text-[11px]" onClick={() => onFocusProject(secondId)}>Focus</Button>
          ) : null}
          <Button size="icon-xs" variant="ghost" aria-label="Close split session" onClick={onClose}>
            <X className="size-3.5" />
          </Button>
        </div>
      </div>
      <ScrollArea className="min-h-0 flex-1 p-3">
        {!candidates.length ? (
          <p className="py-8 text-center text-xs text-slate-500">Create a second project to compare two sessions side by side.</p>
        ) : loading ? (
          <p className="py-8 text-center text-xs text-slate-500">Loading session…</p>
        ) : messages.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">No messages recorded in this session yet.</p>
        ) : (
          <div className="space-y-2.5">
            {messages.map((m) => (
              <div
                key={m.id}
                className={cn(
                  'rounded-xl border px-3 py-2 text-xs leading-relaxed',
                  m.role === 'user'
                    ? 'border-blue-200/80 bg-blue-50/70 text-[#0b1f33]'
                    : 'border-[#e5edf5] bg-white text-slate-700',
                )}
              >
                <p className="mb-1 text-[10px] font-semibold tracking-wide text-slate-400 uppercase">{m.role}</p>
                <p className="whitespace-pre-wrap break-words">{m.text.slice(0, 600)}</p>
              </div>
            ))}
          </div>
        )}
      </ScrollArea>
    </div>
  )
}

/** Model, Mode, Permissions, Effort & Reasoning Popover in the composer toolbar. */
export function CodeModesPopover({
  selectedModel,
  onModelChange,
  agentMode,
  onAgentModeChange,
  permissionMode,
  onPermissionModeChange,
  effortLevel,
  onEffortLevelChange,
  outputStyle,
  onOutputStyleChange,
  plannerExecutor,
  onPlannerExecutorChange,
  deepReasoning,
  onDeepReasoningChange,
  liveModelName,
}: {
  selectedModel: string
  onModelChange: (v: string) => void
  agentMode: CodeAgentMode
  onAgentModeChange: (v: CodeAgentMode) => void
  permissionMode: CodePermissionMode
  onPermissionModeChange: (v: CodePermissionMode) => void
  effortLevel: CodeEffortLevel
  onEffortLevelChange: (v: CodeEffortLevel) => void
  outputStyle: CodeOutputStyle
  onOutputStyleChange: (v: CodeOutputStyle) => void
  plannerExecutor: boolean
  onPlannerExecutorChange: (v: boolean) => void
  deepReasoning: boolean
  onDeepReasoningChange: (v: boolean) => void
  liveModelName: string
}) {
  const modeLabel: Record<CodeAgentMode, string> = {
    agent: 'Agent',
    plan: 'Plan',
    ask: 'Ask',
    debug: 'Debug',
    fast: 'Fast',
  }
  const permLabel: Record<CodePermissionMode, string> = {
    ask: 'Ask before edits',
    auto: 'Auto-accept',
    readonly: 'Read-only',
  }
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="code-modes-trigger"
            className="h-7 gap-1.5 rounded-lg border-[#dbe5f3] bg-[#f8fafd] px-2 text-xs font-medium text-slate-700 hover:bg-blue-50/70 hover:text-blue-700"
          />
        }
      >
        <SlidersHorizontal className="size-3.5 text-blue-600" />
        <span>{modeLabel[agentMode]}</span>
        <span className="text-slate-300">·</span>
        <span className="max-w-[4.5rem] truncate text-[11px] font-normal text-slate-500">{permissionMode === 'ask' ? 'Ask' : permissionMode === 'auto' ? 'Auto' : 'Read'}</span>
      </PopoverTrigger>
      <PopoverContent align="start" side="top" sideOffset={8} className="w-[min(22rem,calc(100vw-1.5rem))] space-y-3 p-3.5" data-testid="code-modes-popover">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[#0b1f33] dark:text-foreground">Model, Mode &amp; Permissions</span>
          <Badge variant="secondary" className="h-5 text-[10px]">{liveModelName || 'Cloud'}</Badge>
        </div>

        <div className="space-y-1.5">
          <Label className="text-[11px] font-medium text-slate-500">Model</Label>
          <Select value={selectedModel} onValueChange={(v) => v && onModelChange(v)}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CODE_MODELS.map((m) => (
                <SelectItem key={m.id} value={m.id} className="text-xs">
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label className="text-[11px] font-medium text-slate-500">Agent Mode</Label>
            <span className="text-[10px] text-slate-400">Ask/Debug/Fast await Rust backend</span>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {(['agent', 'plan', 'ask', 'debug', 'fast'] as CodeAgentMode[]).map((m) => (
              <Button
                key={m}
                type="button"
                size="xs"
                variant={agentMode === m ? 'default' : 'outline'}
                className="h-7 px-1 text-[11px]"
                onClick={() => onAgentModeChange(m)}
              >
                {modeLabel[m]}
              </Button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label className="text-[11px] font-medium text-slate-500">Permissions (persisted)</Label>
            <span className="text-[10px] text-slate-400">Rules await Rust backend</span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(['ask', 'auto', 'readonly'] as CodePermissionMode[]).map((p) => (
              <Button
                key={p}
                type="button"
                size="xs"
                variant={permissionMode === p ? 'default' : 'outline'}
                className="h-7 px-1.5 text-[11px]"
                onClick={() => onPermissionModeChange(p)}
              >
                {permLabel[p]}
              </Button>
            ))}
          </div>
        </div>

        <Separator />

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label className="text-[11px] font-medium text-slate-500">Effort level</Label>
            <Select value={effortLevel} onValueChange={(v) => v && onEffortLevelChange(v as CodeEffortLevel)}>
              <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="low" className="text-xs">Low</SelectItem>
                <SelectItem value="medium" className="text-xs">Medium</SelectItem>
                <SelectItem value="high" className="text-xs">High</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] font-medium text-slate-500">Output style</Label>
            <Select value={outputStyle} onValueChange={(v) => v && onOutputStyleChange(v as CodeOutputStyle)}>
              <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="concise" className="text-xs">Concise</SelectItem>
                <SelectItem value="detailed" className="text-xs">Detailed</SelectItem>
                <SelectItem value="walkthrough" className="text-xs">Walkthrough</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-2 pt-0.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-700 dark:text-foreground">Planner + Executor</span>
            <Switch checked={plannerExecutor} onCheckedChange={onPlannerExecutorChange} aria-label="Planner plus executor" />
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-700 dark:text-foreground">Deep reasoning boost</span>
            <Switch checked={deepReasoning} onCheckedChange={onDeepReasoningChange} aria-label="Deep reasoning boost" />
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
