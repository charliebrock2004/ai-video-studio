import {
  IconDashboard,
  IconFilm,
  IconHeart,
  IconSliders,
  IconSparkle,
} from "@/components/ui/icons";

export interface NavItem {
  href: string;
  label: string;
  icon: typeof IconDashboard;
  /** Shown in the phone tab bar; Settings lives in the account menu instead. */
  mobile: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: IconDashboard, mobile: true },
  { href: "/create", label: "Create", icon: IconSparkle, mobile: true },
  { href: "/videos", label: "My Videos", icon: IconFilm, mobile: true },
  { href: "/favorites", label: "Favorites", icon: IconHeart, mobile: true },
  { href: "/settings", label: "Settings", icon: IconSliders, mobile: true },
];
