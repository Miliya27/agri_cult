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
import { STRINGS } from '@/lib/strings'

export function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-8 sm:px-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">{STRINGS.notFound.title}</CardTitle>
          <CardDescription>{STRINGS.notFound.description}</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">{STRINGS.notFound.code}</p>
        </CardContent>
        <CardFooter>
          <Button asChild className="h-11 w-full">
            <Link to="/login">{STRINGS.notFound.action}</Link>
          </Button>
        </CardFooter>
      </Card>
    </main>
  )
}
