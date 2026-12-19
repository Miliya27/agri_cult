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

export function Register() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Farmer registration</CardTitle>
          <CardDescription>
            Create a Dharti account to book machinery. Registration placeholder.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Registration will connect to <code>POST /api/v1/auth/register</code>.
          </p>
        </CardContent>
        <CardFooter className="flex justify-between gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="/login">Back to sign in</Link>
          </Button>
        </CardFooter>
      </Card>
    </main>
  )
}
