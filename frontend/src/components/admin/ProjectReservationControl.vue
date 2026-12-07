<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { formatProjectDate, formatProjectDateRange } from '../../composables/admin/projectDate'
import { UnauthorizedError } from '../../services/auth.service'
import { reserveProjectProp, type ProjectReservation } from '../../services/project-prop.service'

const props = withDefaults(defineProps<{ projectId: string, propId: string, startDate: string, endDate: string, reservation?: ProjectReservation, listLayout?: boolean, canReserve?: boolean }>(), {
  listLayout: false,
  canReserve: true,
})
const emit = defineEmits<{ refresh: [] }>()
const router = useRouter()
const saving = ref(false)
const error = ref('')
const mustRefresh = ref(false)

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
  <div v-if="listLayout" class="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-3 text-[14px] leading-5 md:contents">
    <div class="min-w-0">
      <p class="text-[12px] leading-4 text-gray-medium md:sr-only">Projektperiode</p>
      <p>{{ formatProjectDateRange(reservation?.startDate ?? startDate, reservation?.endDate ?? endDate) }}</p>
    </div>
    <p v-if="reservation" class="col-start-1 row-start-2 justify-self-start rounded bg-green-50 px-3 py-2 text-[12px] leading-4 font-semibold text-green-800 md:col-auto md:row-auto" role="status">Reserveret til projektet</p>
    <p v-else class="col-start-1 row-start-2 justify-self-start rounded bg-amber-50 px-3 py-2 text-[12px] leading-4 font-semibold text-amber-900 md:col-auto md:row-auto">Gemt til planlægning</p>
    <div class="col-start-2 row-span-2 row-start-1 flex flex-col items-end gap-3 md:col-auto md:row-auto">
      <button v-if="!reservation && canReserve" type="button" :disabled="saving || mustRefresh"
        class="rounded bg-brand px-3 py-2 text-[12px] leading-4 font-semibold text-white hover:bg-[#7d0202] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50" @click="reserve">
        {{ saving ? 'Reserverer…' : 'Reservér til projektet' }}
      </button>
      <slot name="actions" />
    </div>
    <p v-if="error" class="col-span-2 text-brand md:col-span-3 md:col-start-2" role="alert">{{ error }}</p>
    <button v-if="mustRefresh && error" type="button" class="col-span-2 justify-self-start text-brand underline md:col-span-3 md:col-start-2" @click="emit('refresh')">Opdatér projektlisten</button>
  </div>
  <div v-else class="grid gap-2 text-sm">
    <p v-if="reservation" class="rounded bg-green-50 px-3 py-2 font-semibold text-green-800" role="status">Reserveret til projektet: {{ formatProjectDate(reservation.startDate) }} – {{ formatProjectDate(reservation.endDate) }}</p>
    <template v-else>
      <p class="rounded bg-amber-50 px-3 py-2 font-semibold text-amber-900">Gemt til planlægning</p>
      <p class="text-gray-medium">Projektperiode: {{ formatProjectDate(startDate) }} – {{ formatProjectDate(endDate) }}</p>
      <button type="button" :disabled="saving || mustRefresh" class="justify-self-start rounded bg-brand px-3 py-2 font-semibold text-white hover:bg-[#7d0202] disabled:opacity-50" @click="reserve">
        {{ saving ? 'Reserverer…' : 'Reservér til projektet' }}
      </button>
    </template>
    <p v-if="error" class="text-brand" role="alert">{{ error }}</p>
    <button v-if="mustRefresh && error" type="button" class="justify-self-start text-brand underline" @click="emit('refresh')">Opdatér projektlisten</button>
  </div>
</template>
