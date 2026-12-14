<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  decideCurrentAssociationLoan,
  getCurrentAssociationLoan,
  getCurrentAssociationLoans,
  type AssociationLoan,
  type AssociationLoanDetail,
  type LoanDecision,
} from '../../services/association.service'
import { UnauthorizedError } from '../../services/auth.service'
import { getCurrentAssociationProjects, type AssociationProject } from '../../services/project.service'
import { formatProjectDate } from '../../composables/admin/projectDate'
import { loanStatusClasses } from '../../composables/admin/loanStatus'
import StyledDropdown from '../../components/StyledDropdown.vue'
import PropImage from '../../components/PropImage.vue'

type LoanType = 'Lån' | 'Udlån'

const props = defineProps<{ canManageDecisions: boolean, initialLoanId?: string }>()

const router = useRouter()
const loans = ref<AssociationLoan[]>([])
const isLoading = ref(true)
const errorMessage = ref('')
const selectedType = ref<LoanType>('Lån')
const selectedProject = ref('all')
const projects = ref<AssociationProject[]>([])
const projectsLoading = ref(false)
const projectsAttempted = ref(false)
const projectsError = ref('')
const selectedLoanId = ref<string | null>(null)
const selectedLoan = ref<AssociationLoanDetail | null>(null)
const isLoadingDetail = ref(false)
const detailError = ref('')
const decisionError = ref('')
const decisionSuccess = ref('')
const isDeciding = ref(false)
const isRejecting = ref(false)
const rejectionReason = ref('')
let detailRequest = 0
const projectOptions = computed(() => {
  const labels = projects.value.map((project) => `${project.name} (${formatProjectDate(project.startDate)} – ${formatProjectDate(project.endDate)}, ${project.status.toLowerCase()})`)
  return [
    { value: 'all', label: 'Alle lån' },
    { value: 'none', label: 'Lån uden projekt' },
    ...projects.value.map((project, index) => ({
      value: project.id.toLowerCase(),
      label: labels.filter((label) => label === labels[index]).length > 1 ? `${labels[index]} – ${project.id}` : labels[index]!,
    })),
  ]
})
const visibleLoans = computed(() => loans.value.filter((loan) => {
  if (selectedType.value === 'Udlån') return loan.type === 'lending'
  return loan.type === 'loan' && (selectedProject.value === 'all'
    || (selectedProject.value === 'none' ? !loan.projectId : loan.projectId?.toLowerCase() === selectedProject.value))
}))

async function loadProjects(): Promise<void> {
  if (projectsLoading.value) return
  projectsAttempted.value = true
  projectsLoading.value = true
  projectsError.value = ''
  try {
    projects.value = await getCurrentAssociationProjects()
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    projectsError.value = error instanceof Error ? error.message : 'Projekterne kunne ikke hentes.'
  } finally {
    projectsLoading.value = false
  }
}

function ensureProjectsLoaded(): void {
  if (!projectsAttempted.value) void loadProjects()
}

async function loadLoans(): Promise<void> {
  isLoading.value = true
  errorMessage.value = ''
  try {
    loans.value = await getCurrentAssociationLoans()
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    errorMessage.value = error instanceof Error ? error.message : 'Lån og udlån kunne ikke hentes.'
  } finally {
    isLoading.value = false
  }
}

async function openLoan(loanId: string): Promise<void> {
  isRejecting.value = false
  rejectionReason.value = ''
  selectedLoanId.value = loanId
  selectedLoan.value = null
  detailError.value = ''
  decisionError.value = ''
  decisionSuccess.value = ''
  isLoadingDetail.value = true
  const requestId = ++detailRequest
  try {
    const loan = await getCurrentAssociationLoan(loanId)
    if (requestId === detailRequest) {
      selectedLoan.value = loan
      loans.value = loans.value.map((entry) => entry.id === loan.id ? loan : entry)
    }
  } catch (error) {
    if (requestId !== detailRequest) return
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    detailError.value = error instanceof Error ? error.message : 'Lånet kunne ikke hentes.'
  } finally {
    if (requestId === detailRequest) isLoadingDetail.value = false
  }
}

function backToLoans(): void {
  detailRequest++
  selectedLoanId.value = null
  selectedLoan.value = null
  isRejecting.value = false
  rejectionReason.value = ''
  if (router.currentRoute?.value.query.loan) {
    void router.replace({ query: { ...router.currentRoute.value.query, loan: undefined } })
  }
}

async function decideLoan(decision: LoanDecision): Promise<void> {
  const loan = selectedLoan.value
  if (!loan || isDeciding.value) return
  isDeciding.value = true
  decisionError.value = ''
  decisionSuccess.value = ''
  try {
    const result = await decideCurrentAssociationLoan(loan.id, decision, decision === 'Afvist' ? rejectionReason.value : undefined)
    loan.status = decision
    if (decision === 'Afvist') loan.rejectionReason = rejectionReason.value.trim()
    loans.value = loans.value.map((entry) => entry.id === loan.id ? { ...entry, status: decision } : entry)
    decisionSuccess.value = decision === 'Godkendt'
      ? 'Lånet er godkendt.'
      : decision === 'Afvist' ? (result.notificationSent ? 'Lånet er afvist, og anmoderen har fået en besked.' : 'Lånet er afvist. Der blev ikke sendt en personlig besked, fordi anmoderen ikke er tilgængelig.')
        : decision === 'Afleveret' ? 'Lånet er markeret som afleveret.' : 'Lånet er annulleret.'
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    decisionError.value = error instanceof Error ? error.message : 'Lånet kunne ikke behandles.'
  } finally {
    isDeciding.value = false
  }
}

function formatDate(date: string): string {
  return new Intl.DateTimeFormat('da-DK', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00.000Z`))
}

onMounted(() => {
  void loadLoans()
  if (props.initialLoanId) void openLoan(props.initialLoanId)
})
watch(() => props.initialLoanId, (loanId, previousId) => {
  if (loanId && loanId !== selectedLoanId.value) void openLoan(loanId)
  else if (!loanId && previousId && selectedLoanId.value === previousId) backToLoans()
})
</script>

<template>
  <section class="py-10" aria-labelledby="loans-heading">
    <template v-if="selectedLoanId">
      <button type="button" :disabled="isDeciding" class="back-button mb-8 text-base hover:underline disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="backToLoans">
        ← Tilbage til {{ selectedType.toLowerCase() }}
      </button>
      <h2 id="loans-heading" class="text-xl font-bold text-brand">Lånedetaljer</h2>
      <p v-if="isLoadingDetail" class="py-6 text-base text-gray-medium" role="status">Henter lånet…</p>
      <div v-else-if="detailError" class="py-6" role="alert">
        <p class="text-base text-brand">{{ detailError }}</p>
        <button type="button" class="mt-3 text-brand underline" @click="openLoan(selectedLoanId)">Prøv igen</button>
      </div>
      <div v-else-if="selectedLoan" class="mt-6 max-w-3xl">
        <h3 class="text-2xl font-bold">{{ selectedLoan.propName }}</h3>
        <p class="mt-2 text-base text-gray-medium">{{ selectedLoan.type === 'loan' ? 'Lån' : 'Udlån' }}</p>
        <dl class="mt-6 border-t border-[#e2e0e0]">
          <div class="grid gap-1 border-b border-[#e2e0e0] py-4 sm:grid-cols-3">
            <dt class="text-gray-medium">Status</dt>
            <dd class="sm:col-span-2">
              <span class="inline-block rounded px-2 py-1 text-sm" :class="loanStatusClasses[selectedLoan.status]">
                {{ selectedLoan.status }}
              </span>
            </dd>
          </div>
          <div class="grid gap-1 border-b border-[#e2e0e0] py-4 sm:grid-cols-3">
            <dt class="text-gray-medium">{{ selectedLoan.type === 'loan' ? 'Ejerforening' : 'Lånerforening' }}</dt>
            <dd class="sm:col-span-2">{{ selectedLoan.associationName }}</dd>
          </div>
          <div class="grid gap-1 border-b border-[#e2e0e0] py-4 sm:grid-cols-3">
            <dt class="text-gray-medium">Oprettet af</dt>
            <dd class="break-words sm:col-span-2">{{ selectedLoan.requesterName ?? 'Ikke tilgængelig' }}</dd>
          </div>
          <div class="grid gap-1 border-b border-[#e2e0e0] py-4 sm:grid-cols-3">
            <dt class="text-gray-medium">Periode</dt>
            <dd class="sm:col-span-2">{{ formatDate(selectedLoan.startDate) }} – {{ formatDate(selectedLoan.endDate) }}</dd>
          </div>
          <div v-if="selectedLoan.type === 'loan' && selectedLoan.projectName" class="grid gap-1 border-b border-[#e2e0e0] py-4 sm:grid-cols-3">
            <dt class="text-gray-medium">Projekt</dt>
            <dd class="break-words sm:col-span-2">{{ selectedLoan.projectName }}</dd>
          </div>
          <div class="grid gap-1 border-b border-[#e2e0e0] py-4 sm:grid-cols-3">
            <dt class="text-gray-medium">Besked fra låner</dt>
            <dd class="whitespace-pre-wrap break-words sm:col-span-2">{{ selectedLoan.borrowerMessage?.trim() ? selectedLoan.borrowerMessage : 'Ingen besked' }}</dd>
          </div>
          <div v-if="selectedLoan.status === 'Afvist'" class="grid gap-1 border-b border-[#e2e0e0] py-4 sm:grid-cols-3">
            <dt class="text-gray-medium">Forklaring på afvisning</dt>
            <dd class="whitespace-pre-wrap break-words sm:col-span-2">{{ selectedLoan.rejectionReason?.trim() || 'Ingen forklaring' }}</dd>
          </div>
        </dl>
        <p v-if="decisionSuccess" class="mt-5 text-base" role="status">{{ decisionSuccess }}</p>
        <div v-if="decisionError" class="mt-5 text-brand" role="alert">
          <p>{{ decisionError }}</p>
          <button type="button" class="mt-2 underline" @click="openLoan(selectedLoan.id)">Opdatér lånet</button>
        </div>
        <div v-if="canManageDecisions && selectedLoan.type === 'lending' && selectedLoan.status === 'Afventer svar'" class="mt-6 flex flex-wrap gap-3">
          <button type="button" :disabled="isDeciding" class="action-button rounded bg-brand font-semibold text-white hover:bg-[#7d0202] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="decideLoan('Godkendt')">
            {{ isDeciding ? 'Behandler…' : 'Godkend' }}
          </button>
          <button type="button" :disabled="isDeciding" class="action-button rounded border border-brand font-semibold text-brand hover:bg-[#f5eded] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="isRejecting = true">Afvis</button>
        </div>
        <form v-if="isRejecting && selectedLoan.status === 'Afventer svar'" class="mt-5 grid max-w-xl gap-3" @submit.prevent="decideLoan('Afvist')">
          <label for="rejection-reason" class="font-semibold">Forklaring på afvisning <span class="font-normal text-gray-medium">(valgfrit)</span></label>
          <textarea id="rejection-reason" v-model="rejectionReason" maxlength="2000" rows="4" :disabled="isDeciding" class="rounded border border-gray-light p-3 focus-visible:outline-2 focus-visible:outline-brand"></textarea>
          <p class="text-sm text-gray-medium">Anmoderen får en personlig besked, hvis kontoen er tilgængelig. Forklaringen vises også på lånet.</p>
          <div class="flex flex-wrap gap-3">
            <button type="submit" :disabled="isDeciding" class="action-button rounded bg-brand font-semibold text-white disabled:opacity-50">Bekræft afvisning</button>
            <button type="button" :disabled="isDeciding" class="action-button text-brand underline" @click="isRejecting = false">Annuller</button>
          </div>
        </form>
        <div v-if="selectedLoan.type === 'loan' && (selectedLoan.status === 'Afventer svar' || selectedLoan.status === 'Godkendt')" class="mt-6 flex flex-wrap gap-3">
          <button v-if="canManageDecisions && selectedLoan.status === 'Godkendt'" type="button" :disabled="isDeciding" class="action-button rounded bg-brand font-semibold text-white hover:bg-[#7d0202] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="decideLoan('Afleveret')">
            {{ isDeciding ? 'Behandler…' : 'Markér som afleveret' }}
          </button>
          <button type="button" :disabled="isDeciding" class="action-button rounded border border-brand font-semibold text-brand hover:bg-[#f5eded] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="decideLoan('Annulleret')">Annullér lån</button>
        </div>
      </div>
    </template>
    <template v-else>
    <div class="mb-6">
      <div>
        <h2 id="loans-heading" class="text-xl font-bold text-brand">Lån og udlån</h2>
        <p class="mt-2 text-base text-gray-medium">
          Se anmodninger, aftaler og afleveringer samlet ét sted.
        </p>
      </div>
    </div>

    <nav class="mb-5 border-b border-[#e2e0e0]" aria-label="Oversigt over lån og udlån">
      <div class="-mb-px flex gap-8">
        <button
          v-for="type in (['Lån', 'Udlån'] as const)"
          :key="type"
          type="button"
          class="h-12 border-b-2 px-0.5 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          :class="selectedType === type
            ? 'border-brand font-bold text-brand'
            : 'border-transparent text-gray-medium hover:text-brand'"
          :aria-pressed="selectedType === type"
          @click="selectedType = type"
        >
          {{ type }}
        </button>
      </div>
    </nav>
    <p class="mb-5 text-sm text-gray-medium">
      {{ selectedType === 'Lån'
        ? 'Rekvisitter, som foreningen låner fra andre.'
        : 'Foreningens rekvisitter, som lånes ud til andre.' }}
    </p>
    <div v-if="selectedType === 'Lån'" class="mb-5 max-w-sm">
      <label for="loan-project-filter" class="mb-2 block text-sm text-gray-medium">Filtrér efter projekt</label>
      <div @focusin="ensureProjectsLoaded" @click.capture="ensureProjectsLoaded">
        <StyledDropdown id="loan-project-filter" v-model="selectedProject" label="Filtrér efter projekt"
          :options="projectOptions" :busy="projectsLoading" />
      </div>
      <p v-if="projectsLoading" class="mt-2 text-sm text-gray-medium" role="status">Henter projekter…</p>
      <div v-if="projectsError" class="mt-2 text-sm text-brand" role="alert">
        <p>{{ projectsError }}</p>
        <button type="button" class="mt-1 underline" @click="loadProjects">Prøv at hente projekter igen</button>
      </div>
    </div>
    <p v-if="isLoading" class="py-6 text-base text-gray-medium" role="status">Henter lån og udlån…</p>
    <div v-else-if="errorMessage" class="py-6" role="alert">
      <p class="text-base text-brand">{{ errorMessage }}</p>
      <button type="button" class="mt-3 text-brand underline" @click="loadLoans">Prøv igen</button>
    </div>
    <p v-else-if="visibleLoans.length === 0" class="py-6 text-base text-gray-medium">
      {{ selectedType === 'Lån' ? (selectedProject === 'all' ? 'Foreningen har ingen lån.' : 'Der er ingen lån for det valgte filter.') : 'Foreningen har ingen udlån.' }}
    </p>
    <div v-else>
      <div aria-hidden="true" class="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_13rem] gap-4 bg-dropdown-hover px-3 py-3 text-xs leading-5 text-gray-medium md:grid">
        <span>Rekvisit / forening</span>
        <span>Periode</span>
        <span>Status</span>
        <span class="text-right">Handlinger</span>
      </div>
      <ul class="divide-y divide-[#e2e0e0]" :aria-label="`Foreningens ${selectedType.toLowerCase()}`">
        <li v-for="loan in visibleLoans" :key="loan.id" class="min-w-0 py-5 md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_13rem] md:items-center md:gap-4 md:px-3">
          <component :is="loan.propId ? 'button' : 'div'" :type="loan.propId ? 'button' : undefined"
            :aria-label="loan.propId ? `Åbn rekvisit ${loan.propName}` : undefined"
            class="flex min-w-0 w-full items-start gap-4 text-left"
            :class="loan.propId ? 'cursor-pointer rounded hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand' : ''"
            @click="loan.propId && router.push({ name: loan.type === 'lending' ? 'admin-prop-detail' : 'search-prop-detail', params: { propId: loan.propId } })">
            <div class="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded bg-[#f4f2ef]"
              :role="loan.imageId ? undefined : 'img'" :aria-label="loan.imageId ? undefined : `Intet billede af ${loan.propName}`">
              <PropImage v-if="loan.imageId" :prop-id="loan.id" :image-id="loan.imageId" :alt="`Billede af ${loan.propName}`" fit="cover" source="loan" />
              <svg v-else class="size-4 text-[#a39789]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
                <circle cx="8.5" cy="9" r="1.5" />
                <path d="m20.5 15-5-5L6 19.5" />
              </svg>
            </div>
            <div class="min-w-0">
              <p class="break-words text-compact font-bold">{{ loan.propName }}</p>
              <p class="mt-1 break-words text-xs leading-5 text-gray-medium italic">{{ loan.associationName }}</p>
              <p v-if="loan.type === 'loan' && loan.projectName" class="mt-1 break-words text-xs leading-5 text-gray-medium">Projekt: {{ loan.projectName }}</p>
            </div>
          </component>
          <div class="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-3 md:contents">
            <div class="min-w-0 text-compact">
              <p class="text-xs leading-5 text-gray-medium md:sr-only">Periode</p>
              <p>{{ formatDate(loan.startDate) }} – {{ formatDate(loan.endDate) }}</p>
            </div>
            <div class="col-start-1 row-start-2 md:col-auto md:row-auto">
              <span class="inline-block rounded px-3 py-2 text-xs leading-5 font-semibold" :class="loanStatusClasses[loan.status]">{{ loan.status }}</span>
            </div>
            <button type="button" :aria-label="`Se lån for ${loan.propName}`"
              class="col-start-2 row-span-2 row-start-1 ml-auto text-right text-base text-brand underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand md:col-auto md:row-auto"
              @click="openLoan(loan.id)">Se lån</button>
          </div>
        </li>
      </ul>
    </div>
    </template>
  </section>
</template>
