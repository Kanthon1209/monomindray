import { AuthShell } from "@/components/auth-shell"
import { SignupForm } from "@/components/signup-form"

export default function Page() {
  return (
    <AuthShell>
      <SignupForm />
    </AuthShell>
  )
}
