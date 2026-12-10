<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import StyledDropdown from '../../components/StyledDropdown.vue'

interface ExamplePerson {
  id: string
  name: string
  association: string
  role: string
}

interface ExampleMessage {
  id: string
  subject: string
  sender: ExamplePerson
  recipient: ExamplePerson
  date: string
  shortDate: string
  body: string
  unread: boolean
}

const currentPerson: ExamplePerson = { id: 'you', name: 'Ida Ballegaard', association: 'Eksempelforeningen', role: 'Foreningsansvarlig' }
const recipients: ExamplePerson[] = [
  { id: 'anna', name: 'Anna Larsen', association: 'Eksempel Teater', role: 'Rekvisitansvarlig' },
  { id: 'peter', name: 'Peter Nielsen', association: 'Eksempel Scenen', role: 'Foreningsansvarlig' },
]
const messages = ref<ExampleMessage[]>([
  { id: '1', subject: 'Rekvisitter til forårsforestillingen', sender: recipients[0]!, recipient: currentPerson, date: '10. december 2026', shortDate: '10. dec.', body: 'Hej Ida\n\nVi er begyndt at planlægge vores forårsforestilling og leder efter inspiration til scenografien.\n\nHar I mulighed for at mødes på lageret i næste uge?\n\nVenlig hilsen\nAnna', unread: false },
  { id: '2', subject: 'Afhentning af kufferten', sender: recipients[1]!, recipient: currentPerson, date: '9. december 2026', shortDate: '9. dec.', body: 'Hej Ida\n\nI kan hente kufferten på torsdag. Giv gerne besked om, hvornår I kommer.\n\nVenlig hilsen\nPeter', unread: true },
  { id: '3', subject: 'Tak for hjælpen', sender: currentPerson, recipient: recipients[0]!, date: '8. december 2026', shortDate: '8. dec.', body: 'Hej Anna\n\nTak for hjælpen med rekvisitterne til forestillingen.\n\nVenlig hilsen\nIda', unread: false },
])
const mailbox = ref<'inbox' | 'sent'>('inbox')
const selectedId = ref<string | null>('1')
const mobileDetail = ref(false)
const composing = ref(false)
const replying = ref(false)
const recipientId = ref('')
const subject = ref('')
const body = ref('')
const detailHeading = ref<HTMLElement | null>(null)
const formHeading = ref<HTMLElement | null>(null)
const listHeading = ref<HTMLElement | null>(null)
const visibleMessages = computed(() => messages.value.filter((message) =>
  mailbox.value === 'inbox' ? message.recipient.id === currentPerson.id : message.sender.id === currentPerson.id,
))
const selectedMessage = computed(() => visibleMessages.value.find((message) => message.id === selectedId.value))
const recipientOptions = recipients.map((person) => ({
  value: person.id,
  label: `${person.name} – ${person.association} (${person.role})`,
}))

function selectMailbox(value: 'inbox' | 'sent'): void {
  mailbox.value = value
  selectedId.value = null
  mobileDetail.value = false
  composing.value = false
}

async function openMessage(message: ExampleMessage): Promise<void> {
  selectedId.value = message.id
  message.unread = false
  mobileDetail.value = true
  composing.value = false
  await nextTick()
  detailHeading.value?.focus()
}

async function openCompose(reply?: ExampleMessage): Promise<void> {
  replying.value = !!reply
  recipientId.value = reply?.sender.id ?? ''
  subject.value = reply ? (reply.subject.startsWith('Sv: ') ? reply.subject : `Sv: ${reply.subject}`) : ''
  body.value = ''
  composing.value = true
  await nextTick()
  formHeading.value?.focus()
}

async function backToList(): Promise<void> {
  composing.value = false
  mobileDetail.value = false
  await nextTick()
  listHeading.value?.focus()
}
</script>

<template>
  <section class="py-10" aria-labelledby="messages-heading">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 id="messages-heading" class="text-xl font-bold text-brand">Beskeder</h2>
        <p class="mt-2 text-base text-gray-medium">Skriv til de ansvarlige i foreningerne, og hold styr på dine beskeder.</p>
      </div>
      <button type="button" class="action-button rounded bg-brand font-semibold text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="openCompose()">
        + Ny besked
      </button>
    </div>
    <p class="mt-6 rounded border border-[#e2e0e0] bg-dropdown-hover p-4 text-base text-gray-dark">
      Dette er en forhåndsvisning med eksempeldata. Beskeder og modtagere er ikke virkelige, og beskeder kan endnu ikke sendes eller gemmes.
    </p>

    <div class="mt-8 flex gap-7 border-b border-[#e2e0e0]" aria-label="Beskedmapper">
      <button v-for="folder in (['inbox', 'sent'] as const)" :key="folder" type="button"
        class="border-b-2 py-4 text-base focus-visible:outline-2 focus-visible:outline-brand"
        :class="mailbox === folder ? 'border-brand font-bold text-brand' : 'border-transparent text-gray-medium hover:text-brand'"
        :aria-pressed="mailbox === folder" @click="selectMailbox(folder)">
        {{ folder === 'inbox' ? 'Indbakke' : 'Sendte' }}
      </button>
    </div>

    <div class="border-b border-[#e2e0e0] md:grid md:grid-cols-[minmax(240px,350px)_minmax(0,1fr)]">
      <div :class="(mobileDetail || composing) ? 'hidden md:block' : ''" class="min-w-0 md:border-r md:border-[#e2e0e0]">
        <h3 ref="listHeading" tabindex="-1" class="sr-only">{{ mailbox === 'inbox' ? 'Indbakke' : 'Sendte beskeder' }}</h3>
        <p v-if="!visibleMessages.length" class="p-5 text-gray-medium">Ingen eksempelbeskeder i denne mappe.</p>
        <ul v-else :aria-label="mailbox === 'inbox' ? 'Eksempelbeskeder i indbakken' : 'Sendte eksempelbeskeder'" class="divide-y divide-[#e2e0e0]">
          <li v-for="message in visibleMessages" :key="message.id">
            <button type="button" class="w-full border-l-2 px-4 py-5 text-left hover:bg-dropdown-hover focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand"
              :class="selectedId === message.id && !composing ? 'border-brand bg-[#f8f3f3]' : 'border-transparent'"
              :aria-current="selectedId === message.id && !composing ? 'true' : undefined"
              @click="openMessage(message)">
              <span class="flex items-start justify-between gap-3">
                <span class="min-w-0 break-words text-compact font-bold">{{ message.subject }}</span>
                <span class="shrink-0 text-xs text-gray-medium">{{ message.shortDate }}</span>
              </span>
              <span class="mt-2 block text-xs">{{ mailbox === 'inbox' ? message.sender.name : message.recipient.name }}</span>
              <span class="block text-xs text-gray-medium">{{ mailbox === 'inbox' ? message.sender.association : message.recipient.association }}</span>
              <span class="mt-2 line-clamp-2 text-xs leading-5 text-gray-medium">{{ message.body }}</span>
              <span v-if="message.unread && mailbox === 'inbox'" class="mt-2 block text-xs font-bold text-brand">Ulæst</span>
            </button>
          </li>
        </ul>
      </div>

      <div :class="(!mobileDetail && !composing) ? 'hidden md:block' : ''" class="min-w-0 p-5 sm:p-8">
        <template v-if="composing">
          <button type="button" class="back-button mb-6 hover:underline focus-visible:outline-2 focus-visible:outline-brand" @click="backToList">← Tilbage til beskeder</button>
          <h3 ref="formHeading" tabindex="-1" class="text-xl font-bold">{{ replying ? 'Svar på besked' : 'Ny besked' }}</h3>
          <p class="mt-2 text-sm text-gray-medium">Formularen er en forhåndsvisning. Ingen beskeder sendes eller gemmes.</p>
          <form class="mt-6 grid max-w-2xl gap-5" @submit.prevent>
            <div class="grid gap-2">
              <label for="message-recipient" class="text-sm text-gray-medium">Modtager</label>
              <StyledDropdown id="message-recipient" v-model="recipientId" label="Modtager" :options="recipientOptions" />
              <p class="text-xs text-gray-medium">Modtagerne er eksempler og ikke platformens brugere.</p>
            </div>
            <label for="message-subject" class="grid gap-2 text-sm text-gray-medium">Emne
              <input id="message-subject" v-model="subject" class="h-control rounded border border-gray-light px-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-brand" />
            </label>
            <label for="message-body" class="grid gap-2 text-sm text-gray-medium">Besked
              <textarea id="message-body" v-model="body" rows="8" class="min-h-32 rounded border border-gray-light p-3 text-base text-gray-dark focus-visible:outline-2 focus-visible:outline-brand"></textarea>
            </label>
            <div class="flex flex-wrap items-center gap-4">
              <button type="submit" disabled class="action-button rounded bg-brand font-semibold text-white opacity-50">Send besked</button>
              <span class="text-sm text-gray-medium">Afsendelse er ikke tilgængelig endnu.</span>
            </div>
          </form>
        </template>
        <template v-else-if="selectedMessage">
          <button type="button" class="back-button mb-6 hover:underline focus-visible:outline-2 focus-visible:outline-brand md:hidden" @click="backToList">← Tilbage til beskeder</button>
          <h3 ref="detailHeading" tabindex="-1" class="break-words text-xl font-bold">{{ selectedMessage.subject }}</h3>
          <dl class="mt-6 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-3 border-b border-[#e2e0e0] pb-6 text-sm">
            <dt class="text-gray-medium">Fra</dt>
            <dd class="min-w-0 break-words"><span class="font-semibold">{{ selectedMessage.sender.name }}</span><br /><span class="text-gray-medium">{{ selectedMessage.sender.association }} · {{ selectedMessage.sender.role }}</span></dd>
            <dt class="text-gray-medium">Til</dt>
            <dd class="min-w-0 break-words">{{ selectedMessage.recipient.name }} · {{ selectedMessage.recipient.association }}</dd>
            <dt class="text-gray-medium">Dato</dt>
            <dd>{{ selectedMessage.date }}</dd>
          </dl>
          <p class="mt-6 whitespace-pre-wrap break-words text-base leading-7">{{ selectedMessage.body }}</p>
          <button v-if="mailbox === 'inbox'" type="button" class="action-button mt-6 rounded bg-brand font-semibold text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="openCompose(selectedMessage)">Svar på besked</button>
        </template>
        <p v-else class="text-gray-medium">Vælg en eksempelbesked for at læse den.</p>
      </div>
    </div>
  </section>
</template>
