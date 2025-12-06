// Random cat phrases for different interactions
// Keep phrases short (~30 chars max) as they display above the cat

export const CAT_PHRASES = {
  idle: [
    "Mrrp?",
    "*stretches*",
    "*yawns*",
    "Pet me!",
    "Nyaa~",
    "*purrs*",
    "Bored...",
    "*tail swish*",
    "Mrrow?",
    "*blinks slowly*",
    "Notice me!",
    "*licks paw*",
  ],
  taskAdded: [
    "Good hooman!",
    "Let's do it!",
    "Noted, nya~",
    "Nice goal!",
    "Purrfect plan!",
  ],
  pomodoroStart: [
    "Focus time!",
    "Let's gooo!",
    "You got this!",
    "Paw-ductivity!",
    "Grind time!",
  ],
  pomodoroPause: [
    "Break time?",
    "Paused, nya",
    "Taking a break~",
  ],
  pomodoroResume: [
    "Back to work!",
    "Here we go!",
    "Let's continue!",
  ],
  pomodoroComplete: [
    "Great job!",
    "Purrfect!",
    "Well done!",
    "Amazing!",
    "*proud meow*",
  ],
  breakStart: [
    "Rest time~",
    "Take it easy!",
    "Relax, nya~",
    "Good job!",
  ],
  petted: [
    "Purrr~",
    "Love you!",
    "*happy meow*",
    "More pets!",
    "Nya~ ♡",
    "*purrs loudly*",
  ],
};

export const pickRandom = <T>(arr: T[]): T => 
  arr[Math.floor(Math.random() * arr.length)];
