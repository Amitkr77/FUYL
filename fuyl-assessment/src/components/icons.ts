import {
  AlarmClock,
  Apple,
  Armchair,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  Bike,
  Bone,
  Brain,
  CloudSun,
  Coffee,
  Droplets,
  Drumstick,
  Dumbbell,
  Egg,
  Footprints,
  Frown,
  Hourglass,
  House,
  Leaf,
  Meh,
  Monitor,
  Moon,
  MoonStar,
  Shuffle,
  ShieldCheck,
  Shield,
  Smile,
  Sparkles,
  Sprout,
  Sun,
  SunDim,
  Thermometer,
  Wind,
  Zap,
  type LucideIcon,
} from "lucide-react";

/** One recognisable icon per focus area (report, profile panel, priorities). */
export const AREA_ICON: Record<string, LucideIcon> = {
  energy: Zap,
  sleep: Moon,
  stress: Wind,
  focus: Brain,
  gut: Sprout,
  immunity: ShieldCheck,
  skin: Sparkles,
  fitness: Dumbbell,
  ageing: Hourglass,
  liver: Droplets,
  nutrients: Apple,
};

/**
 * Icons on answer tiles for the main questions (key → option value → icon),
 * so options can be recognised at a glance. Questions not listed show text only.
 */
const OPTION_ICON: Record<string, Record<string, LucideIcon>> = {
  diet: { veg: Leaf, vegan: Sprout, eggetarian: Egg, jain: Leaf, nonveg: Drumstick },
  priorities: AREA_ICON,
  checkin: { tired: Zap, sleep: Moon, stress: Wind, gut: Sprout, colds: Thermometer, focus: Brain, skin: Sparkles, joints: Bone, none: Smile },
  activity: { sitting: Armchair, light: Footprints, regular: Bike, intense: Dumbbell },
  sun: { rarely: CloudSun, some: SunDim, lots: Sun },
  work: { desk: Monitor, field: Sun, mixed: Shuffle, shifts: MoonStar, home: House },
  energy: { good: BatteryFull, slump: BatteryMedium, tired: BatteryLow },
  sleep: { well: Moon, falling: Hourglass, waking: AlarmClock, unrested: Coffee },
  stress: { low: Smile, moderate: Meh, high: Frown },
  focus: { sharp: Brain, sometimes: Meh, foggy: CloudSun },
  colds: { rarely: Shield, sometimes: Thermometer, often: Thermometer },
};

export const optionIcon = (questionKey: string, value: string): LucideIcon | undefined => OPTION_ICON[questionKey]?.[value];
