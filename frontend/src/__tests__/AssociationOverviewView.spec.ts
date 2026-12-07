import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AssociationOverviewView from '../views/AssociationOverviewView.vue'
import { UnauthorizedError } from '../services/auth.service'

const { overview, replace } = vi.hoisted(() => ({
  overview: vi.fn(), replace: vi.fn(),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace }) }))
vi.mock('../services/association.service', () => ({ getAssociationOverview: overview }))
const response = (associations: unknown[]) => ({ associations, currentAssociationId: 'ABCDEF0123456789ABCDEF01' })

describe('association overview', () => {
  beforeEach(() => {
    overview.mockResolvedValue(response([
      {
        id: 'abcdef0123456789abcdef01', name: 'Teater',
        contactPerson: { name: 'Kontakt', email: 'kontakt@example.dk', phone: '+45 12345678' },
        storageLocations: [
          { id: '1', address: 'Industrivej 7', postalCode: '6740', city: 'Bramming' },
          { id: '2', address: 'Teatervej 2', postalCode: '6700', city: 'Esbjerg' },
        ],
        hasUnavailableStorageLocations: false,
        hasUnavailableContactInformation: false,
      },
      { id: 'fedcba9876543210fedcba98', name: 'Andet teater', contactPerson: null, storageLocations: [], hasUnavailableContactInformation: false, hasUnavailableStorageLocations: false },
    ]))
  })
  afterEach(() => {
    overview.mockReset()
    replace.mockReset()
  })

  it.each([true, false])('warns without hiding valid locations when data is incomplete: %s', async (hasValidLocation) => {
    overview.mockResolvedValue(response([
      {
        id: 'abcdef0123456789abcdef01', name: 'Teater', contactPerson: null,
        storageLocations: hasValidLocation ? [{ id: '1', address: 'Industrivej 7', postalCode: '6740', city: 'Bramming' }] : [],
        hasUnavailableStorageLocations: true,
        hasUnavailableContactInformation: false,
      },
      { id: 'fedcba9876543210fedcba98', name: 'Andet teater', contactPerson: null, storageLocations: [], hasUnavailableContactInformation: false, hasUnavailableStorageLocations: false },
    ]))
    const wrapper = mount(AssociationOverviewView)
    await flushPromises()
    const cards = wrapper.findAll('article')
    expect(cards[0]!.text()).toContain('En eller flere lageradresser kunne ikke vises.')
    expect(cards[0]!.text()).not.toContain('Ingen lageradresser oplyst.')
    expect(cards[0]!.get('summary').text()).toBe('Lageradresser')
    expect(cards[0]!.text().includes('Industrivej 7')).toBe(hasValidLocation)
    expect(cards[1]!.text()).toContain('Ingen lageradresser oplyst.')
  })

  it('shows valid contact fields and a warning without affecting other associations', async () => {
    overview.mockResolvedValue(response([
      { id: 'abcdef0123456789abcdef01', name: 'Teater', contactPerson: { name: 'Kontakt', email: '', phone: '+45 12345678' }, storageLocations: [], hasUnavailableContactInformation: true, hasUnavailableStorageLocations: false },
      { id: 'fedcba9876543210fedcba98', name: 'Andet teater', contactPerson: null, storageLocations: [], hasUnavailableContactInformation: false, hasUnavailableStorageLocations: false },
    ]))
    const wrapper = mount(AssociationOverviewView)
    await flushPromises()
    const cards = wrapper.findAll('article')
    expect(cards[0]!.text()).toContain('Kontakt')
    expect(cards[0]!.get('a[href="tel:+45 12345678"]').text()).toBe('+45 12345678')
    expect(cards[0]!.find('a[href^="mailto:"]').exists()).toBe(false)
    expect(cards[0]!.text()).toContain('Ikke tilgængelig')
    expect(cards[0]!.text()).toContain('En eller flere kontaktoplysninger kunne ikke vises.')
    expect(cards[1]!.text()).toContain('Ikke oplyst')
    expect(cards[1]!.text()).not.toContain('En eller flere kontaktoplysninger kunne ikke vises.')
  })

  it('displays contacts, own association and expandable linked locations', async () => {
    const wrapper = mount(AssociationOverviewView)
    await flushPromises()
    expect(wrapper.text()).toContain('2 foreninger')
    const cards = wrapper.findAll('article')
    expect(cards[0]!.text()).toContain('Din forening')
    expect(cards[0]!.get('a[href="mailto:kontakt@example.dk"]').text()).toBe('kontakt@example.dk')
    expect(cards[0]!.get('a[href="tel:+45 12345678"]').attributes('href')).toBe('tel:+45 12345678')
    expect(cards[0]!.get('summary').text()).toBe('Lageradresser (2)')
    expect(cards[0]!.text()).toContain('Industrivej 7')
    expect(cards[0]!.text()).toContain('Teatervej 2')
    expect(cards[1]!.text()).toContain('Ikke oplyst')
    expect(cards[1]!.text()).toContain('Ingen lageradresser oplyst.')
    expect(cards[1]!.text()).not.toContain('Din forening')
  })

  it('shows a clear placeholder for an unavailable name and keeps the remaining data visible', async () => {
    overview.mockResolvedValue(response([
      { id: 'abcdef0123456789abcdef01', name: null, contactPerson: { name: 'Kontakt', email: 'kontakt@example.dk', phone: '' }, storageLocations: [{ id: '1', address: 'Industrivej 7', postalCode: '6740', city: 'Bramming' }], hasUnavailableContactInformation: false, hasUnavailableStorageLocations: false },
      { id: 'fedcba9876543210fedcba98', name: 'Andet teater', contactPerson: null, storageLocations: [], hasUnavailableContactInformation: false, hasUnavailableStorageLocations: false },
    ]))
    const wrapper = mount(AssociationOverviewView)
    await flushPromises()
    const cards = wrapper.findAll('article')
    expect(cards[0]!.get('h3').text()).toBe('Foreningens navn er ikke tilgængeligt')
    expect(cards[0]!.text()).toContain('Din forening')
    expect(cards[0]!.text()).toContain('Kontakt')
    expect(cards[0]!.text()).toContain('Industrivej 7')
    expect(cards[1]!.get('h3').text()).toBe('Andet teater')
  })

  it('handles an empty overview', async () => {
    overview.mockResolvedValue(response([]))
    const wrapper = mount(AssociationOverviewView)
    await flushPromises()
    expect(wrapper.text()).toContain('Der er endnu ingen foreninger')
  })

  it('shows errors and retries', async () => {
    overview.mockRejectedValueOnce(new Error('Kunne ikke hente foreninger'))
    const wrapper = mount(AssociationOverviewView)
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Kunne ikke hente foreninger')
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('2 foreninger')
  })

  it('redirects to login when the session expires', async () => {
    overview.mockRejectedValueOnce(new UnauthorizedError())
    mount(AssociationOverviewView)
    await flushPromises()
    expect(replace).toHaveBeenCalledWith({ name: 'login', query: { redirect: '/associations' } })
  })
})
