<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { UnauthorizedError } from '../../services/auth.service'
import { getProjectProps, removeProjectProp, type ProjectProp } from '../../services/project-prop.service'
import PropCard from '../PropCard.vue'
import RemoveProjectPropDialog from './RemoveProjectPropDialog.vue'
import ProjectReservationControl from './ProjectReservationControl.vue'
import ProjectStatusTooltip from './ProjectStatusTooltip.vue'
import { formatProjectDateRange } from '../../composables/admin/projectDate'
import { loanStatusClasses } from '../../composables/admin/loanStatus'
import type { ProjectLoan } from '../../services/project-prop.service'

const props = defineProps<{ projectId: string, status: 'Aktivt' | 'Afsluttet', associationName?: string, startDate: string, endDate: string }>()
const router = useRouter()
const list = ref<ProjectProp[]>([])
const isLoading = ref(true)
const error = ref('')
const selected = ref<ProjectProp | null>(null)
const removalTrigger = ref<HTMLButtonElement | null>(null)
const heading = ref<HTMLElement | null>(null)
const isRemoving = ref(false)
const removalError = ref('')
const mustRefresh = ref(false)
const success = ref('')
const loanLabels: Record<ProjectLoan['status'], string> = {
  'Afventer svar': 'Lån anmodet',
  'Godkendt': 'Lånt',
  'Afvist': 'Afvist',
  'Annulleret': 'Annulleret',
  'Afleveret': 'Afleveret',
}
const loanDescriptions: Record<ProjectLoan['status'], string> = {
  'Afventer svar': 'En låneanmodning er sendt til ejerforeningen og afventer svar.',
  'Godkendt': 'Ejerforeningen har godkendt lånet i den viste låneperiode.',
  'Afvist': 'Ejerforeningen har afvist låneanmodningen.',
  'Annulleret': 'Låneanmodningen eller lånet er blevet annulleret.',
  'Afleveret': 'Lånet er registreret som afleveret.',
}
async function handleError(value: unknown, fallback: string): Promise<string> {
  if (value instanceof UnauthorizedError) {
    await router.replace({ name: 'login' })
    return ''
  }
  return value instanceof Error ? value.message : fallback
}

async function loadList(): Promise<void> {
  isLoading.value = true
  error.value = ''
  try {
    list.value = await getProjectProps(props.projectId)
  } catch (value) {
    error.value = await handleError(value, 'Rekvisitlisten kunne ikke hentes.')
  } finally {
    isLoading.value = false
  }
}

async function refreshReservation(): Promise<void> {
  await loadList()
  await nextTick()
  heading.value?.focus()
}

function confirmRemoval(prop: ProjectProp, event: MouseEvent): void {
  removalTrigger.value = event.currentTarget instanceof HTMLButtonElement ? event.currentTarget : null
  selected.value = prop
  removalError.value = ''
  mustRefresh.value = false
  success.value = ''
}

async function closeDialog(): Promise<void> {
  selected.value = null
  await nextTick()
  if (removalTrigger.value?.isConnected) removalTrigger.value.focus()
  else heading.value?.focus()
}

async function remove(): Promise<void> {
  if (!selected.value || isRemoving.value || mustRefresh.value) return
  isRemoving.value = true
  removalError.value = ''
  try {
    const item = selected.value
    await removeProjectProp(props.projectId, item.propId)
    list.value = list.value.filter((prop) => prop.propId !== item.propId)
    success.value = `"${item.name}" er fjernet fra rekvisitlisten.`
    await closeDialog()
  } catch (value) {
    removalError.value = await handleError(value, 'Rekvisitten kunne ikke fjernes.')
    if (removalError.value) mustRefresh.value = true
  } finally {
    isRemoving.value = false
  }
}

async function refreshAfterRemoval(): Promise<void> {
  if (isRemoving.value) return
  isRemoving.value = true
  try {
    list.value = await getProjectProps(props.projectId)
    await closeDialog()
  } catch (value) {
    removalError.value = await handleError(value, 'Rekvisitlisten kunne ikke hentes.')
  } finally {
    isRemoving.value = false
  }
}

onMounted(loadList)
</script>

<template>
  <section class="mt-8 border-t border-[#e2e0e0] pt-8" aria-labelledby="project-list-heading">
    <h3 id="project-list-heading" ref="heading" tabindex="-1" class="text-xl font-bold">Rekvisitliste</h3>
    <p class="mt-3 max-w-[700px] text-base text-gray-medium"><template v-if="status === 'Aktivt'">Gå til Egne rekvisitter, åbn en rekvisit, og vælg dette projekt for at tilføje den til listen.</template><template v-else>Der kan ikke tilføjes rekvisitter herfra til afsluttede projekter.</template> Rekvisitter på listen er ikke reserveret, før du reserverer dem til projektet.</p>
    <p v-if="success" class="mt-4 text-green-800" role="status">{{ success }}</p>
    <p v-if="isLoading" class="mt-4 text-gray-medium" role="status">Henter rekvisitliste…</p>
    <div v-else-if="error" class="mt-4 text-brand" role="alert">
      <p>{{ error }}</p>
      <button type="button" class="mt-2 underline" @click="loadList">Prøv igen</button>
    </div>
    <p v-else-if="!list.length" class="mt-4 text-gray-medium">Der er endnu ingen rekvisitter på projektlisten.</p>
    <div v-else class="mt-8">
      <div aria-hidden="true" class="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_13rem] gap-4 bg-dropdown-hover px-3 py-3 text-xs leading-5 text-gray-medium md:grid">
        <span>Rekvisit</span>
        <span>Periode</span>
        <span>Status</span>
        <span class="text-right">Handlinger</span>
      </div>
      <ul class="divide-y divide-[#e2e0e0]" aria-label="Projektets rekvisitter">
      <li v-for="prop in list" :key="prop.propId" class="min-w-0 py-5 first:pt-0 md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_13rem] md:items-center md:gap-x-4 md:gap-y-3 md:px-3 md:first:pt-5">
        <PropCard
          :prop-id="prop.propId"
          :name="prop.name"
          :description="prop.deleted ? 'Slettet rekvisit' : prop.description"
          :image-id="prop.deleted ? undefined : prop.imageId"
          :image-source="prop.external ? 'search' : 'association'"
          :association-name="prop.external ? prop.associationName : associationName"
          :clickable="!prop.deleted && (!prop.external || prop.available)"
          compact
          @select="router.push({ name: prop.external ? 'search-prop-detail' : 'admin-prop-detail', params: { propId: prop.propId } })"
        />
        <ProjectReservationControl v-if="!prop.deleted && !prop.external"
          :key="`${prop.propId}-${prop.reservation?.id ?? 'unreserved'}`" :project-id="projectId" :prop-id="prop.propId" :prop-name="prop.name"
          :start-date="startDate" :end-date="endDate" :reservation="prop.reservation"
          :can-reserve="status === 'Aktivt'" list-layout @refresh="refreshReservation">
          <template #actions>
            <button type="button" :aria-label="`Fjern ${prop.name} fra rekvisitlisten`"
              class="action-button justify-self-end text-right text-brand underline hover:text-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              @click="confirmRemoval(prop, $event)">Fjern fra listen</button>
          </template>
        </ProjectReservationControl>
        <div v-else-if="prop.external" class="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-3 md:contents">
          <div class="min-w-0 text-compact">
            <p class="text-xs leading-5 text-gray-medium">Låneperiode</p>
            <p v-if="prop.loan">{{ formatProjectDateRange(prop.loan.startDate, prop.loan.endDate) }}</p>
            <p v-else>Ikke tilgængelig</p>
          </div>
          <div class="col-start-1 row-start-2 md:col-auto md:row-auto">
            <ProjectStatusTooltip v-if="prop.loan"
              :label="loanLabels[prop.loan.status]"
              :description="loanDescriptions[prop.loan.status]"
              :color-classes="loanStatusClasses[prop.loan.status]"
            />
            <p v-else class="text-xs leading-5 text-gray-medium">Lånets status er ikke tilgængelig.</p>
            <p v-if="prop.loan?.multipleActive" class="mt-1 text-xs leading-5 text-brand">Flere aktive lån er tilknyttet. Se Lån.</p>
          </div>
          <button type="button" :aria-label="`Fjern ${prop.name} fra rekvisitlisten`"
            class="action-button col-start-2 row-span-2 row-start-1 ml-auto text-right text-brand underline hover:text-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand md:col-auto md:row-auto"
            @click="confirmRemoval(prop, $event)">Fjern fra listen</button>
        </div>
        <button v-else type="button" :aria-label="`Fjern ${prop.name} fra rekvisitlisten`"
          class="action-button mt-4 block ml-auto text-right text-brand underline hover:text-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand md:col-start-4 md:mt-0"
          @click="confirmRemoval(prop, $event)">Fjern fra listen</button>
      </li>
      </ul>
    </div>
    <RemoveProjectPropDialog v-if="selected" :name="selected.name" :external="selected.external" :busy="isRemoving" :error="removalError" :must-refresh="mustRefresh"
      @cancel="closeDialog" @confirm="remove" @refresh="refreshAfterRemoval" />
  </section>
</template>
