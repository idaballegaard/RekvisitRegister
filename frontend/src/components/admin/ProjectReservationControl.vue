<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import { formatProjectDate, formatProjectDateRange } from '../../composables/admin/projectDate'
import { UnauthorizedError } from '../../services/auth.service'
import { deleteCurrentPropReservation } from '../../services/association.service'
import { reserveProjectProp, type ProjectReservation } from '../../services/project-prop.service'
import ProjectStatusTooltip from './ProjectStatusTooltip.vue'

const props = withDefaults(defineProps<{ projectId: string, propId: string, propName?: string, startDate: string, endDate: string, reservation?: ProjectReservation, listLayout?: boolean, canReserve?: boolean }>(), {
  listLayout: false,
  canReserve: true,
})
const emit = defineEmits<{ refresh: [] }>()
const router = useRouter()
const saving = ref(false)
const error = ref('')
const mustRefresh = ref(false)
const removalDialog = ref<HTMLDialogElement | null>(null)
const removalTrigger = ref<HTMLButtonElement | null>(null)
const cancelButton = ref<HTMLButtonElement | null>(null)
const showingRemoval = ref(false)

async function openRemoval(): Promise<void> {
  if (saving.value || mustRefresh.value || !props.reservation) return
  error.value = ''
  showingRemoval.value = true
  await nextTick()
  removalDialog.value?.showModal()
  cancelButton.value?.focus()
}

async function closeRemoval(): Promise<void> {
  if (saving.value) return
  if (mustRefresh.value) {
    emit('refresh')
    return
  }
  showingRemoval.value = false
  await nextTick()
  removalTrigger.value?.focus()
}

async function removeReservation(): Promise<void> {
  if (saving.value || mustRefresh.value || !props.reservation) return
  saving.value = true
  error.value = ''
  try {
    await deleteCurrentPropReservation(props.propId, props.reservation.id)
    showingRemoval.value = false
    mustRefresh.value = true
    emit('refresh')
  } catch (value) {
    if (value instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    error.value = value instanceof Error ? value.message : 'Reservationen kunne ikke fjernes.'
    mustRefresh.value = true
  } finally {
    saving.value = false
  }
}

async function reserve(): Promise<void> {
  if (saving.value || mustRefresh.value || props.reservation || !props.canReserve) return
  saving.value = true
  error.value = ''
  try {
    await reserveProjectProp(props.projectId, props.propId)
    mustRefresh.value = true
    emit('refresh')
  } catch (value) {
    if (value instanceof UnauthorizedError) {
      await router.replace({ name: 'login' })
      return
    }
    error.value = value instanceof Error ? value.message : 'Reservationen kunne ikke oprettes.'
    mustRefresh.value = true
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="listLayout" class="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-3 text-compact md:contents">
    <div class="min-w-0">
      <p class="text-xs leading-5 text-gray-medium md:sr-only">Projektperiode</p>
      <p>{{ formatProjectDateRange(reservation?.startDate ?? startDate, reservation?.endDate ?? endDate) }}</p>
    </div>
    <ProjectStatusTooltip
      class="col-start-1 row-start-2 justify-self-start md:col-auto md:row-auto"
      :label="reservation ? 'Reserveret til projektet' : 'Gemt til planlægning'"
      :description="reservation
        ? 'Rekvisitten er reserveret til projektet i den viste periode.'
        : 'Rekvisitten er gemt på projektets liste, men er endnu ikke reserveret.'"
      :color-classes="reservation ? 'bg-green-100 text-green-800' : 'bg-blue-100 text-blue-800'"
    />
    <div class="col-start-2 row-span-2 row-start-1 flex flex-col items-end gap-3 md:col-auto md:row-auto">
      <button v-if="!reservation && canReserve" type="button" :disabled="saving || mustRefresh"
        class="action-button rounded bg-brand font-semibold text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50" @click="reserve">
        {{ saving ? 'Reserverer…' : 'Reservér til projektet' }}
      </button>
      <button v-if="reservation" ref="removalTrigger" type="button" :disabled="saving || mustRefresh"
        :aria-label="propName ? `Fjern reservation for ${propName}` : 'Fjern reservation'"
        class="action-button text-right text-brand underline hover:text-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50"
        @click="openRemoval">Fjern reservation</button>
      <slot name="actions" />
    </div>
    <p v-if="error && !showingRemoval" class="col-span-2 text-brand md:col-span-3 md:col-start-2" role="alert">{{ error }}</p>
    <button v-if="mustRefresh && error && !showingRemoval" type="button" class="col-span-2 justify-self-start text-brand underline md:col-span-3 md:col-start-2" @click="emit('refresh')">Opdatér projektlisten</button>
    <dialog v-if="showingRemoval" ref="removalDialog" class="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg bg-white p-6 text-gray-dark shadow-xl backdrop:bg-gray-dark/60"
      :aria-labelledby="`remove-reservation-title-${propId}`" :aria-describedby="`remove-reservation-description-${propId}`" @cancel.prevent="closeRemoval">
      <h2 :id="`remove-reservation-title-${propId}`" class="text-xl font-bold text-brand">Fjern reservation?</h2>
      <p :id="`remove-reservation-description-${propId}`" class="mt-3 leading-6">
        Vil du fjerne projektets reservation<template v-if="propName"> for <span class="font-semibold">"{{ propName }}"</span></template>?
        Rekvisitten bliver på projektlisten og er ikke længere reserveret til projektet.
      </p>
      <p v-if="error" class="mt-4 text-brand" role="alert">{{ error }} Opdatér projektlisten, før du prøver igen.</p>
      <div class="mt-6 flex flex-wrap justify-end gap-3">
        <button ref="cancelButton" type="button" :disabled="saving" class="action-button rounded border border-gray-light font-semibold hover:bg-gray-50 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          @click="closeRemoval">{{ mustRefresh ? 'Opdatér projektlisten' : 'Annuller' }}</button>
        <button type="button" :disabled="saving || mustRefresh" class="action-button rounded bg-brand font-semibold text-white hover:bg-[#7d0202] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          @click="removeReservation">{{ saving ? 'Fjerner…' : 'Fjern reservation' }}</button>
      </div>
    </dialog>
  </div>
  <div v-else class="grid gap-2 text-sm">
    <p v-if="reservation" class="rounded bg-green-50 px-3 py-2 font-semibold text-green-800" role="status">Reserveret til projektet: {{ formatProjectDate(reservation.startDate) }} – {{ formatProjectDate(reservation.endDate) }}</p>
    <template v-else>
      <p class="rounded bg-blue-50 px-3 py-2 font-semibold text-blue-800">Gemt til planlægning</p>
      <p class="text-gray-medium">Projektperiode: {{ formatProjectDate(startDate) }} – {{ formatProjectDate(endDate) }}</p>
      <button type="button" :disabled="saving || mustRefresh" class="action-button justify-self-start rounded bg-brand font-semibold text-white hover:bg-[#7d0202] disabled:opacity-50" @click="reserve">
        {{ saving ? 'Reserverer…' : 'Reservér til projektet' }}
      </button>
    </template>
    <p v-if="error" class="text-brand" role="alert">{{ error }}</p>
    <button v-if="mustRefresh && error" type="button" class="justify-self-start text-brand underline" @click="emit('refresh')">Opdatér projektlisten</button>
  </div>
</template>
