import type { InjectionKey } from 'vue'

export const refreshUnreadMessagesKey: InjectionKey<() => void> = Symbol('refreshUnreadMessages')
