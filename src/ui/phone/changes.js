// What each version of the phone app brought, newest first. The app shows it (Settings, "What changed"), and android/build.js puts the newest
// ones next to the APK, so an older app can show what the update brings before you take it. **bold** works. v: the version, d: its day
(typeof module === 'undefined' ? window : module.exports).CHANGES = [
  { v: '1.2.3', d: '2026-12-25', items: [
    '**Wrapped:** the average temperatures have their page also with only a few sessions, day by day.',
  ] },
  { v: '1.2.2', d: '2026-12-25', items: [
    '**The colors of the widgets:** the background is painted in another way, because on Xiaomi phones it stayed grey whatever you picked.',
    '**What changed:** this list. Before an update you also see what it brings.',
  ] },
  { v: '1.2.0', d: '2026-12-24', items: [
    '**Choose device:** connect the phone to more than one PC and choose which one it shows. The widgets change with it, and each PC keeps its own numbers.',
    '**Reads the code from further away:** the camera of the app needs less time to find it.',
    '**A new first screen** that shows where the code is.',
    '**The dot turns red sooner** when the PC is off.',
    '**Send is faster:** the picture of your Wrapped is ready before you press it.',
  ] },
  { v: '1.0.0', d: '2026-12-24', items: [
    '**The first one:** averages and records, sessions with their charts, screen time, fans, parts and the look you like.',
    '**Widgets:** screen time, apps, processor and graphics card on your home screen. They follow the look of the app, or you pick their colors.',
    '**Updates itself:** it looks on GitHub for a newer version, also with the PC off, and updates with one button. Your widgets stay.',
    '**Your own order:** move the boxes, hide them and bring them back.',
    '**Wrapped:** your most played games, hours, highest FPS, temperatures and resolutions of a month, a year or the dates you pick, in cards.',
  ] },
];
