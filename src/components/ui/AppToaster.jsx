import { Toaster } from 'sonner'

export default function AppToaster() {
  return (
    <Toaster
      position="bottom-center"
      richColors
      closeButton
      expand={false}
      offset="calc(20px + env(safe-area-inset-bottom))"
      toastOptions={{
        style: {
          background: 'var(--raised)',
          color: 'var(--text)',
          border: '1px solid var(--outline, var(--line))',
          borderRadius: '14px',
          fontFamily: 'var(--font-ui)',
        },
      }}
    />
  )
}
