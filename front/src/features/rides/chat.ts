export type ChatRole = "user" | "partner";
export type ChatMessage = { id: string; role: ChatRole; text: string; createdAt: string };
export type ChatFeed = { messages: ChatMessage[]; role: ChatRole; active: boolean };
export type ChatSuggestions = { suggestions: string[]; source: "gemini" | "fallback" };
export const MAX_CHAT_LENGTH = 1000;
export const CHAT_HISTORY_LIMIT = 100;
