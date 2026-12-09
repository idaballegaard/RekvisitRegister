<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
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
import StyledDropdown from '../../components/StyledDropdown.vue'

type LoanType = 'Lån' | 'Udlån'

defineProps<{ canManageDecisions: boolean }>()

const statusClasses: Record<AssociationLoan['status'], string> = {
  'Afventer svar': 'bg-yellow-100 text-yellow-800',
  'Godkendt': 'bg-green-100 text-green-800',
  'Afvist': 'bg-red-100 text-red-800',
  'Afleveret': 'bg-blue-100 text-blue-800',
  'Annulleret': 'bg-gray-100 text-gray-800',
}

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
}

async function decideLoan(decision: LoanDecision): Promise<void> {
  const loan = selectedLoan.value
  if (!loan || isDeciding.value) return
  isDeciding.value = true
  decisionError.value = ''
  decisionSuccess.value = ''
  try {
    await decideCurrentAssociationLoan(loan.id, decision)
    loan.status = decision
    loans.value = loans.value.map((entry) => entry.id === loan.id ? { ...entry, status: decision } : entry)
    decisionSuccess.value = decision === 'Godkendt'
      ? 'Lånet er godkendt.'
      : decision === 'Afvist' ? 'Lånet er afvist.'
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

onMounted(loadLoans)
</script>

<template>
  <section class="py-10" aria-labelledby="loans-heading">
    <template v-if="selectedLoanId">
      <button type="button" :disabled="isDeciding" class="mb-8 text-base font-semibold text-brand hover:underline disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="backToLoans">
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
              <span class="inline-block rounded px-2 py-1 text-sm" :class="statusClasses[selectedLoan.status]">
                {{ selectedLoan.status }}
              </span>
            </dd>
          </div>
          <div class="grid gap-1 border-b border-[#e2e0e0] py-4 sm:grid-cols-3">
            <dt class="text-gray-medium">{{ selectedLoan.type === 'loan' ? 'Ejerforening' : 'Lånerforening' }}</dt>
            <dd class="sm:col-span-2">{{ selectedLoan.associationName }}</dd>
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
          <button type="button" :disabled="isDeciding" class="action-button rounded border border-brand font-semibold text-brand hover:bg-[#f5eded] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="decideLoan('Afvist')">Afvis</button>
        </div>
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
    <div v-else class="overflow-x-auto">
      <table class="w-full min-w-[580px] border-collapse text-left text-base">
        <caption class="sr-only">Foreningens {{ selectedType.toLowerCase() }}</caption>
        <thead class="bg-[#f8f7f7] text-sm font-normal text-gray-medium">
          <tr>
            <th scope="col" class="w-[40%] px-3 py-3 font-normal">Rekvisit / forening</th>
            <th scope="col" class="w-[25%] px-3 py-3 font-normal">Periode</th>
            <th scope="col" class="w-[22%] px-3 py-3 font-normal">Status</th>
            <th scope="col" class="relative px-3 py-3 font-normal"><span class="sr-only">Handling</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="loan in visibleLoans" :key="loan.id" class="border-b border-[#e2e0e0]">
            <td class="px-3 py-4">
              <span class="block">{{ loan.propName }}</span>
              <span class="mt-1 block text-sm text-gray-medium">{{ loan.associationName }}</span>
              <span v-if="loan.type === 'loan' && loan.projectName" class="mt-1 block break-words text-sm text-gray-medium">Projekt: {{ loan.projectName }}</span>
            </td>
            <td class="px-3 py-4">{{ formatDate(loan.startDate) }} – {{ formatDate(loan.endDate) }}</td>
            <td class="px-3 py-4">
              <span
                class="inline-block rounded px-2 py-1 text-sm"
                :class="statusClasses[loan.status]"
              >
                {{ loan.status }}
              </span>
            </td>
            <td class="px-3 py-4">
              <button
                type="button"
                :aria-label="`Se lån for ${loan.propName}`"
                class="cursor-pointer text-brand underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                @click="openLoan(loan.id)"
              >
                Se lån
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    </template>
  </section>
</template>
