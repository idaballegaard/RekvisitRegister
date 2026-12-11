<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import StyledDropdown from '../../components/StyledDropdown.vue'
import { roleNames } from '../../composables/admin/roleNames'
import { UnauthorizedError } from '../../services/auth.service'
import { getMessage, getMessageRecipients, getMessages, MessageSendUncertainError, sendMessage, type Message, type MessagePerson } from '../../services/message.service'

const router = useRouter()
const messages = ref<Message[]>([])
const recipients = ref<MessagePerson[]>([])
const loading = ref(false)
const loadingRecipients = ref(false)
const recipientsLoaded = ref(false)
const saving = ref(false)
const error = ref('')
const success = ref('')
const uncertain = ref(false)
let loadVersion = 0
let composeVersion = 0
const mailbox = ref<'inbox' | 'sent'>('inbox')
const selectedId = ref<string | null>(null)
const selectedMessage = ref<Message | null>(null)
const mobileDetail = ref(false)
const composing = ref(false)
const replying = ref(false)
const replyId = ref<string | undefined>()
const recipientId = ref('')
const subject = ref('')
const body = ref('')
const detailHeading = ref<HTMLElement | null>(null)
const formHeading = ref<HTMLElement | null>(null)
const listHeading = ref<HTMLElement | null>(null)
const recipientOptions = computed(() => recipients.value.map((person) => ({
  value: person.id,
  label: `${person.name} – ${person.association} (${roleNames[person.role]})`,
})))

async function showError(value: unknown): Promise<void> {
  if (value instanceof UnauthorizedError) {
    await router.replace({ name: 'login' })
    return
  }
  error.value = value instanceof Error ? value.message : 'Beskederne kunne ikke behandles.'
}

async function load(): Promise<void> {
  const version = ++loadVersion
  loading.value = true
  error.value = ''
  try {
    const result = await getMessages(mailbox.value)
    if (version === loadVersion) messages.value = result
  } catch (value) {
    if (version === loadVersion) await showError(value)
  } finally {
    if (version === loadVersion) loading.value = false
  }
}

function selectMailbox(value: 'inbox' | 'sent'): void {
  if (saving.value) return
  composeVersion++
  mailbox.value = value
  selectedId.value = null
  selectedMessage.value = null
  mobileDetail.value = false
  composing.value = false
  messages.value = []
  void load()
}

async function openMessage(message: Message): Promise<void> {
  if (saving.value) return
  composeVersion++
  selectedId.value = message.id
  selectedMessage.value = null
  mobileDetail.value = true
  composing.value = false
  error.value = ''
  try {
    const result = await getMessage(message.id)
    if (selectedId.value !== message.id || composing.value) return
    selectedMessage.value = result
    const index = messages.value.findIndex((item) => item.id === result.id)
    if (index >= 0) messages.value[index] = result
    await nextTick()
    detailHeading.value?.focus()
  } catch (value) { await showError(value) }
}

async function loadRecipients(version: number): Promise<void> {
  loadingRecipients.value = true
  recipientsLoaded.value = false
  error.value = ''
  try {
    const result = await getMessageRecipients()
    if (version !== composeVersion) return
    recipients.value = result
    recipientsLoaded.value = true
    if (replying.value && !result.some((person) => person.id === recipientId.value)) {
      error.value = 'Afsenderen kan ikke længere vælges som modtager.'
    }
  } catch (value) {
    if (version === composeVersion) await showError(value)
  } finally {
    if (version === composeVersion) loadingRecipients.value = false
  }
}

async function openCompose(reply?: Message): Promise<void> {
  if (saving.value) return
  const version = ++composeVersion
  replying.value = !!reply
  replyId.value = reply?.id
  recipientId.value = reply?.sender.id ?? ''
  subject.value = reply ? (reply.subject.startsWith('Sv: ') ? reply.subject : `Sv: ${reply.subject}`) : ''
  body.value = ''
  composing.value = true
  uncertain.value = false
  error.value = ''
  success.value = ''
  recipients.value = []
  void loadRecipients(version)
  await nextTick()
  formHeading.value?.focus()
}

async function backToList(): Promise<void> {
  if (saving.value) return
  composeVersion++
  composing.value = false
  mobileDetail.value = false
  selectedId.value = null
  selectedMessage.value = null
  await nextTick()
  listHeading.value?.focus()
}
async function submit(): Promise<void> {
  if (saving.value || uncertain.value || loadingRecipients.value || !recipientsLoaded.value
    || !recipientOptions.value.some((person) => person.value === recipientId.value)) return
  saving.value = true
  error.value = ''
  try {
    await sendMessage({ recipientId: recipientId.value, subject: subject.value, body: body.value, ...(replyId.value ? { inReplyToId: replyId.value } : {}) })
    composing.value = false
    mailbox.value = 'sent'
    mobileDetail.value = false
    selectedId.value = null
    selectedMessage.value = null
    success.value = 'Beskeden er sendt.'
    await load()
  } catch (value) {
    if (value instanceof MessageSendUncertainError) uncertain.value = true
    await showError(value)
  } finally { saving.value = false }
}
function formatDate(value: string, short = false): string {
  return new Intl.DateTimeFormat('da-DK', short ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value))
}
onMounted(load)
</script>

<template>
  <section class="py-10" aria-labelledby="messages-heading">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 id="messages-heading" class="text-xl font-bold text-brand">Beskeder</h2>
        <p class="mt-2 text-base text-gray-medium">Skriv til de ansvarlige i foreningerne, og hold styr på dine beskeder.</p>
      </div>
      <button type="button" :disabled="saving" class="action-button rounded bg-brand font-semibold text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50" @click="openCompose()">
        + Ny besked
      </button>
    </div>
    <p v-if="success" role="status" class="mt-6 text-green-800">{{ success }}</p>
    <p v-if="error" role="alert" class="mt-6 text-brand">{{ error }}</p>

    <div class="mt-8 flex gap-7 border-b border-[#e2e0e0]" aria-label="Beskedmapper">
      <button v-for="folder in (['inbox', 'sent'] as const)" :key="folder" type="button"
        :disabled="saving"
        class="border-b-2 py-4 text-base focus-visible:outline-2 focus-visible:outline-brand"
        :class="mailbox === folder ? 'border-brand font-bold text-brand' : 'border-transparent text-gray-medium hover:text-brand'"
        :aria-pressed="mailbox === folder" @click="selectMailbox(folder)">
        {{ folder === 'inbox' ? 'Indbakke' : 'Sendte' }}
      </button>
    </div>

    <div class="border-b border-[#e2e0e0] md:grid md:grid-cols-[minmax(240px,350px)_minmax(0,1fr)]">
      <div :class="(mobileDetail || composing) ? 'hidden md:block' : ''" class="min-w-0 md:border-r md:border-[#e2e0e0]">
        <h3 ref="listHeading" tabindex="-1" class="sr-only">{{ mailbox === 'inbox' ? 'Indbakke' : 'Sendte beskeder' }}</h3>
        <p v-if="loading" class="p-5 text-gray-medium" role="status">Henter beskeder…</p>
        <button v-else-if="error && !composing" type="button" class="m-5 text-brand underline" @click="load">Prøv igen</button>
        <p v-else-if="!messages.length" class="p-5 text-gray-medium">Ingen beskeder i denne mappe.</p>
        <ul v-else :aria-label="mailbox === 'inbox' ? 'Beskeder i indbakken' : 'Sendte beskeder'" class="divide-y divide-[#e2e0e0]">
          <li v-for="message in messages" :key="message.id">
            <button type="button" :disabled="saving" class="w-full border-l-2 px-4 py-5 text-left hover:bg-dropdown-hover focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand disabled:opacity-50"
              :class="selectedId === message.id && !composing ? 'border-brand bg-[#f8f3f3]' : 'border-transparent'"
              :aria-current="selectedId === message.id && !composing ? 'true' : undefined"
              @click="openMessage(message)">
              <span class="flex items-start justify-between gap-3">
                <span class="min-w-0 break-words text-compact font-bold">{{ message.subject }}</span>
                <span class="shrink-0 text-xs text-gray-medium">{{ formatDate(message.createdAt, true) }}</span>
              </span>
              <span class="mt-2 block text-xs">{{ mailbox === 'inbox' ? message.sender.name : message.recipient.name }}</span>
              <span class="block text-xs text-gray-medium">{{ mailbox === 'inbox' ? message.sender.association : message.recipient.association }}</span>
              <span class="mt-2 line-clamp-2 text-xs leading-5 text-gray-medium">{{ message.body }}</span>
              <span v-if="!message.readAt && mailbox === 'inbox'" class="mt-2 block text-xs font-bold text-brand">Ulæst</span>
            </button>
          </li>
        </ul>
      </div>

      <div :class="(!mobileDetail && !composing) ? 'hidden md:block' : ''" class="min-w-0 p-5 sm:p-8">
        <template v-if="composing">
          <button type="button" class="back-button mb-6 hover:underline focus-visible:outline-2 focus-visible:outline-brand" @click="backToList">← Tilbage til beskeder</button>
          <h3 ref="formHeading" tabindex="-1" class="text-xl font-bold">{{ replying ? 'Svar på besked' : 'Ny besked' }}</h3>
          <form class="mt-6 grid max-w-2xl gap-5" @submit.prevent="submit">
            <div class="grid gap-2">
              <label for="message-recipient" class="text-sm text-gray-medium">Modtager</label>
              <StyledDropdown id="message-recipient" v-model="recipientId" label="Modtager" :options="recipientOptions" :disabled="saving || replying || loadingRecipients || !recipientsLoaded" required />
              <p v-if="loadingRecipients" class="text-xs text-gray-medium" role="status">Henter modtagere…</p>
              <button v-else-if="!recipientsLoaded" type="button" class="justify-self-start text-brand underline" @click="loadRecipients(composeVersion)">Prøv at hente modtagere igen</button>
              <p v-else-if="!recipientOptions.length" class="text-xs text-gray-medium">Ingen modtagere er tilgængelige.</p>
            </div>
            <label for="message-subject" class="grid gap-2 text-sm text-gray-medium">Emne
              <input id="message-subject" v-model="subject" required maxlength="120" :disabled="saving" class="h-control rounded border border-gray-light px-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-brand" />
            </label>
            <label for="message-body" class="grid gap-2 text-sm text-gray-medium">Besked
              <textarea id="message-body" v-model="body" rows="8" required maxlength="5000" :disabled="saving" class="min-h-32 rounded border border-gray-light p-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-brand"></textarea>
            </label>
            <div class="flex flex-wrap items-center gap-4">
              <button type="submit" :disabled="saving || uncertain || loadingRecipients || !recipientsLoaded || !recipientOptions.some((person) => person.value === recipientId)" class="action-button rounded bg-brand font-semibold text-white hover:bg-[#7d0202] disabled:opacity-50">{{ saving ? 'Sender…' : 'Send besked' }}</button>
            </div>
          </form>
        </template>
        <template v-else-if="selectedMessage">
          <button type="button" class="back-button mb-6 hover:underline focus-visible:outline-2 focus-visible:outline-brand md:hidden" @click="backToList">← Tilbage til beskeder</button>
          <h3 ref="detailHeading" tabindex="-1" class="break-words text-xl font-bold">{{ selectedMessage.subject }}</h3>
          <dl class="mt-6 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-3 border-b border-[#e2e0e0] pb-6 text-sm">
            <dt class="text-gray-medium">Fra</dt>
            <dd class="min-w-0 break-words"><span class="font-semibold">{{ selectedMessage.sender.name }}</span><br /><span class="text-gray-medium">{{ selectedMessage.sender.association }} · {{ roleNames[selectedMessage.sender.role] }}</span></dd>
            <dt class="text-gray-medium">Til</dt>
            <dd class="min-w-0 break-words">{{ selectedMessage.recipient.name }} · {{ selectedMessage.recipient.association }}</dd>
            <dt class="text-gray-medium">Dato</dt>
            <dd>{{ formatDate(selectedMessage.createdAt) }}</dd>
          </dl>
          <p class="mt-6 whitespace-pre-wrap break-words text-base leading-7">{{ selectedMessage.body }}</p>
          <RouterLink v-if="selectedMessage.type === 'loanRejection' && selectedMessage.loanId" :to="{ name: 'admin', query: { tab: 'loans', loan: selectedMessage.loanId } }" class="mt-4 inline-block text-brand underline">Se lånet</RouterLink>
          <button v-if="mailbox === 'inbox'" type="button" class="action-button mt-6 rounded bg-brand font-semibold text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="openCompose(selectedMessage)">Svar på besked</button>
        </template>
        <p v-else class="text-gray-medium">Vælg en besked for at læse den.</p>
      </div>
    </div>
  </section>
</template>
