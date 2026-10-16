import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { Button } from "../ui/button";

export const ToggleTheme = () => {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <Button
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      size="icon"
      variant="ghost"
      className="w-auto justify-start px-3 lg:w-9 lg:justify-center lg:px-0">
      <div className="flex items-center gap-2 dark:hidden">
        <Moon />
        <span className="block lg:hidden">Dark mode</span>
      </div>

      <div className="hidden items-center gap-2 dark:flex">
        <Sun />
        <span className="block lg:hidden">Light mode</span>
      </div>

      <span className="sr-only">Change theme</span>
    </Button>
  );
};
