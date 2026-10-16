"use client";

import React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { ChevronRightIcon, Menu } from "lucide-react";

import { productList, routeList } from "@/@data/navbar";

import Icon from "@/components/icon";
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from "@/components/ui/sheet";
import Logo from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ToggleTheme } from "@/components/layout/toogle-theme";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  navigationMenuTriggerStyle
} from "@/components/ui/navigation-menu";

export const Navbar = () => {
  const [isOpen, setIsOpen] = React.useState(false);
  const [isScrolled, setIsScrolled] = React.useState(false);

  React.useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 16);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className="sticky top-2 z-40 lg:top-5">
      <div className="container">
        <div
          className={cn(
            "bg-background/70 flex items-center justify-between rounded-2xl border p-3 backdrop-blur-md transition-all duration-300",
            isScrolled && "bg-background/90 border-primary/15"
          )}>
          <Logo />
          {/* <!-- Mobile --> */}
          <div className="flex items-center lg:hidden">
            <Sheet open={isOpen} onOpenChange={setIsOpen}>
              <SheetTrigger asChild>
                <Button size="icon" variant="ghost" aria-label="Open menu">
                  <Menu className="size-5" />
                </Button>
              </SheetTrigger>

              <SheetContent
                side="left"
                className="bg-card border-secondary flex flex-col justify-between rounded-tr-2xl rounded-br-2xl">
                <div>
                  <SheetHeader className="mb-2">
                    <SheetTitle className="flex items-center">
                      <Logo />
                    </SheetTitle>
                  </SheetHeader>

                  <div className="flex flex-col gap-1 px-2">
                    {routeList.map(({ href, label }) => (
                      <Button
                        key={href}
                        onClick={() => setIsOpen(false)}
                        asChild
                        variant="ghost"
                        className="h-11 justify-start px-2 text-base">
                        <Link href={href}>{label}</Link>
                      </Button>
                    ))}
                  </div>
                </div>

                <SheetFooter className="flex-col items-stretch justify-start gap-2 sm:flex-col">
                  <Separator className="mb-2" />
                  <ToggleTheme />
                  <Button variant="outline" size="lg" asChild>
                    <Link href="/login" onClick={() => setIsOpen(false)}>
                      Log in
                    </Link>
                  </Button>
                  <Button size="lg">
                    Get Started
                    <ChevronRightIcon />
                  </Button>
                </SheetFooter>
              </SheetContent>
            </Sheet>
          </div>

          {/* <!-- Desktop --> */}
          <NavigationMenu className="mx-auto hidden lg:block">
            <NavigationMenuList className="space-x-0">
              <NavigationMenuItem>
                <NavigationMenuTrigger className="bg-transparent">Products</NavigationMenuTrigger>
                <NavigationMenuContent>
                  <div className="w-72 gap-4">
                    <ul className="flex flex-col">
                      {productList.map(({ title, description, icon }) => (
                        <li key={title}>
                          <Link
                            href="/"
                            className="hover:bg-muted flex items-start gap-4 rounded-lg p-3 text-sm transition-colors">
                            <div className="icon-bubble size-9">
                              <Icon name={icon} className="size-4" />
                            </div>
                            <div>
                              <p className="text-foreground mb-1 leading-none font-semibold">
                                {title}
                              </p>
                              <p className="text-muted-foreground line-clamp-2">{description}</p>
                            </div>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                </NavigationMenuContent>
              </NavigationMenuItem>

              <NavigationMenuItem>
                {routeList.map(({ href, label }) => (
                  <NavigationMenuLink
                    key={href}
                    asChild
                    className={cn(navigationMenuTriggerStyle(), "hover:bg-muted! bg-transparent!")}>
                    <Link href={href}>{label}</Link>
                  </NavigationMenuLink>
                ))}
              </NavigationMenuItem>
            </NavigationMenuList>
          </NavigationMenu>

          <div className="hidden items-center lg:flex">
            <ToggleTheme />

            <div className="ms-2 flex gap-2">
              <Button size="lg" variant="ghost" asChild>
                <Link href="/login">Log in</Link>
              </Button>
              <Button size="lg">
                Get Started
                <ChevronRightIcon />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
