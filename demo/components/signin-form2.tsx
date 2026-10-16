import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, GithubIcon, GitlabIcon, Star } from "lucide-react";

import Logo from "@/components/layout/logo";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";

export default function LoginPage() {
  return (
    <div className="min-h-screen w-full lg:grid lg:grid-cols-2">
      <div className="flex min-h-screen flex-col px-5 py-6 sm:px-8 lg:order-2 lg:py-8">
        <div className="flex items-center justify-between">
          <Logo />
          <Button variant="ghost" size="sm" className="text-muted-foreground" asChild>
            <Link href="/">
              <ArrowLeft />
              Back to home
            </Link>
          </Button>
        </div>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center space-y-8 py-12">
          <div className="space-y-2">
            <h1 className="text-4xl">Welcome back</h1>
            <p className="text-muted-foreground">Sign in to your Cosmic account to continue.</p>
          </div>

          <form action="#" className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email">Email address</Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                required
                className="h-10"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                required
                className="h-10"
              />
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Checkbox id="rememberMe" />
                <Label htmlFor="rememberMe" className="font-normal">
                  Remember me
                </Label>
              </div>

              <Link href="#" className="text-primary text-sm font-medium hover:underline">
                Forgot your password?
              </Link>
            </div>

            <Button type="submit" size="lg" className="btn-bezel w-full">
              Sign in
            </Button>
          </form>

          <div className="space-y-6">
            <div className="relative flex items-center gap-2">
              <Separator className="flex-1" />
              <span className="text-muted-foreground shrink-0 text-sm">or continue with</span>
              <Separator className="flex-1" />
            </div>

            <div className="grid gap-3">
              <Button variant="outline" size="lg" className="relative w-full">
                <span className="absolute start-4">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                    width="24"
                    height="24">
                    <path d="M12 2a9.96 9.96 0 0 1 6.29 2.226a1 1 0 0 1 .04 1.52l-1.51 1.362a1 1 0 0 1 -1.265 .06a6 6 0 1 0 2.103 6.836l.001 -.004h-3.66a1 1 0 0 1 -.992 -.883l-.007 -.117v-2a1 1 0 0 1 1 -1h6.945a1 1 0 0 1 .994 .89c.04 .367 .061 .737 .061 1.11c0 5.523 -4.477 10 -10 10s-10 -4.477 -10 -10s4.477 -10 10 -10z"></path>
                  </svg>
                </span>
                Continue with Google
              </Button>
              <Button variant="outline" size="lg" className="relative w-full">
                <span className="absolute start-4">
                  <GithubIcon aria-hidden="true" />
                </span>
                Continue with GitHub
              </Button>
              <Button variant="outline" size="lg" className="relative w-full">
                <span className="absolute start-4">
                  <GitlabIcon aria-hidden="true" />
                </span>
                Continue with GitLab
              </Button>
            </div>
          </div>

          <p className="text-muted-foreground text-center text-sm">
            Don&apos;t have an account?{" "}
            <Link href="#" className="text-primary font-medium hover:underline">
              Start your free trial
            </Link>
          </p>
        </div>
      </div>

      <div className="relative hidden p-3 lg:order-1 lg:block">
        <div className="from-primary/25 via-primary/10 to-muted relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border bg-linear-to-br p-10 xl:p-14">
          <div className="bg-dots pointer-events-none absolute inset-0 mask-radial-from-0% mask-radial-to-80% mask-radial-at-top-left" />

          <figure className="relative max-w-lg space-y-6">
            <div className="flex gap-0.5">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star key={i} className="fill-primary text-primary size-4" />
              ))}
            </div>
            <blockquote className="font-heading text-3xl leading-tight xl:text-4xl">
              &ldquo;Cosmic transformed our workflow. The automation features saved us countless
              hours, and the insights helped us make smarter decisions.&rdquo;
            </blockquote>
            <figcaption className="flex items-center gap-3">
              <Avatar className="ring-background size-10 ring-2">
                <AvatarImage src="https://i.pravatar.cc/96?img=25" alt="Sophia Collins" />
                <AvatarFallback>SC</AvatarFallback>
              </Avatar>
              <div>
                <div className="font-semibold">Sophia Collins</div>
                <div className="text-muted-foreground text-sm">Cybersecurity Analyst</div>
              </div>
            </figcaption>
          </figure>

          <div className="relative -mr-10 -mb-10 xl:-mr-14 xl:-mb-14">
            <div className="bg-background/40 rounded-tl-xl border-t border-l p-1.5 backdrop-blur-sm">
              <Image
                className="w-full rounded-tl-lg border-t border-l dark:hidden"
                src="/hero-image-light.png"
                alt="Cosmic dashboard preview"
                width={1332}
                height={813}
                unoptimized
              />
              <Image
                className="hidden w-full rounded-tl-lg border-t border-l dark:block"
                src="/hero-image-dark.png"
                alt="Cosmic dashboard preview"
                width={1331}
                height={810}
                unoptimized
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
