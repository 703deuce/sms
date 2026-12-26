'use client'
import { createContext, useContext } from 'react'
import type { ListedAgentFile } from '@/lib/agent-lab/file-url'

export type SentAttachment = { name: string; url: string; downloadUrl: string }
export type ChatFiles = { conversation: string | null; files: readonly ListedAgentFile[] }

export const ChatFilesContext = createContext<ChatFiles>({ conversation: null, files: [] })
export const useChatFiles = () => useContext(ChatFilesContext)
