import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

export function Login() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Sign in to Dharti</CardTitle>
          <CardDescription>
            Farm machinery rentals near Indore. Login form placeholder.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Authentication will connect to <code>POST /api/v1/auth/login</code>.
          </p>
        </CardContent>
        <CardFooter className="flex justify-between gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="/register">Create account</Link>
          </Button>
        </CardFooter>
      </Card>
    </main>
  )
}
