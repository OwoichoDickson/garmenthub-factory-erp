import { Dialog } from '../ui'

const WIDTHS = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl', xl: 'max-w-6xl' }

// Older pages' modal API, rendered with the shared Dialog.
export default function Modal({ open, onClose, title, children, footer, size = 'md' }) {
  return <Dialog open={open} onClose={onClose} title={title} footer={footer} width={WIDTHS[size] || WIDTHS.md}>{children}</Dialog>
}
