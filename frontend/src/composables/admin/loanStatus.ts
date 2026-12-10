import type { AssociationLoan } from '../../services/association.service'

export const loanStatusClasses: Record<AssociationLoan['status'], string> = {
  'Afventer svar': 'bg-yellow-100 text-yellow-800',
  'Godkendt': 'bg-green-100 text-green-800',
  'Afvist': 'bg-red-100 text-red-800',
  'Annulleret': 'bg-gray-100 text-gray-800',
  'Afleveret': 'bg-blue-100 text-blue-800',
}
