# SRP Character Stage

Gives your theater of the mind scenes faces, weather and light. It is a stage for Foundry VTT v14 with no map and no dialogue box: you still tell the story and play it out loud, and everyone can see who is there. The GM brings actors on stage, places and frames them, and adds effects. Every player sees the same stage. Players talk as usual, and a name plate under each character shows who is who.

![Three characters on stage in front of a sunset, with light and dust](https://srpmango.com/static/w/readme-stage.webp)

<table>
  <tr>
    <td valign="top" width="33%"><img src="https://srpmango.com/static/w/readme-stage-2.webp" alt="Framing"><br><b>Framing</b><br>Full, half or bust. Drag to move, mirror, or single someone out.</td>
    <td valign="top" width="33%"><img src="https://srpmango.com/static/w/readme-stage-3.webp" alt="Backdrop and light"><br><b>Backdrop and light</b><br>An image, a video or the scene's own art, with grading, backlight and rim light.</td>
    <td valign="top" width="33%"><img src="https://srpmango.com/static/w/readme-stage-4.webp" alt="Character effects"><br><b>Character effects</b><br>Each with its own strength, and more for the whole scene.</td>
  </tr>
</table>

## Install

In Foundry's **Add-on Modules** tab press **Install Module** and paste this into **Manifest URL**:

```
https://github.com/srpthemangoeater/srp-character-stage/releases/latest/download/module.json
```

## Compatibility

| | Supported | Tested on |
| --- | --- | --- |
| **Foundry VTT** | 14 | 14.368, 14.369 |
| **Game system** | Any | Fabula Ultima (`projectfu`) 5.0.0-rc.2, D&D 5e (`dnd5e`) 6.0.5, Pathfinder 2e (`pf2e`) 8.5.1 |

The stage only uses the name and picture of an actor, so it does not depend on a system. Foundry 13 and older are not supported. Foundry 15 has not been tried.

## Bringing actors on stage (GM)

- **Actors tab:** right-click an actor and choose **Bring on stage** or **Take off stage**.
- **Token HUD:** use the mask button in the right column.
- **Token controls:** the **Character Stage** button opens the Director.

Clicking an actor in the sidebar still opens its sheet as usual. The stage opens when the first actor comes on, and it stays as it is through reloads and scene changes.

## The Director

The window has three tabs. Its header has two switches: **Open / Closed** opens or closes the stage for players and keeps everything on it, and **Studio** is explained below.

### Cast

Who is on stage, then every other actor in the folders of the Actors tab. Search to find someone, click to bring them on. For someone on stage there are buttons for the spotlight (dims everyone else), the name plate and taking them off. Click their name for the rest:

- **Framing:** Full, Half or Bust, and **Size**. Growing keeps the head in place and lets the feet go off stage.
- **Mirror**, **To back**, **To front** and **Reset** (back to the usual place and size).
- **Stage art:** a picture or video used on stage instead of the actor's own.
- **Name players see** and a censor (`???`, `■■■` or the first letter only). Players only ever receive the censored text.

### Effects

Choose the scene or a character at the top. Every tile shows what the effect looks like on that target. Click a tile to switch the effect on, and use the settings below it: strength, color, style, size, speed, where it comes from. Click it again to switch it off.

- **Scene, Backdrop:** the backdrop (a file, or the image of the scene you are on) and 11 effects on it, such as Color, Blur, Water, Ripple, Ribbed glass or Newsprint.
- **Scene, Weather:** Rain, Snow, Fog and Sunrays. Rain can run down a **wet glass**, behind or in front of the characters.
- **Scene, Particles:** nine kinds, such as Motes, Embers, Petals, Galaxy and Shards. Each is drawn behind the characters, in front of them, or both.
- **Scene, Light:** grading, rim light and backlight on everyone. Their colors come from the backdrop, or you pick them. The backlight is **Soft**, an even haze, or **Rays**, beams that fan out behind each character.
- **Scene, Finish:** laid over everything on the stage, like the last step of a film: Bloom, Vignette, Film grain, Color fringe, Soft focus, Light leak, Letterbox, Old film, Old screen and Glitch. Vignette, Old film, Old screen and Glitch can also cover the backdrop alone (**On**). Name plates move above the letterbox.
- **Character, Look:** 17 effects, such as Electric, Metal, Hologram, Echo, Circle, Glitch, Silhouette and Breathe.
- **Character, Status:** Burning, Frozen, Poisoned and nine more, in pixel art that follows the character. Each has a strength; the three strongest are shown.
- **Character, Action:** press one, and it happens once for everyone: hits, a fireball, lightning, healing, a level up and more. In Studio mode only you see it.
- **Character, Arriving and Leaving:** Fade, Glitch, Decay, Dust or Shred, with a time and a color, or one of the pixel effects. **Preview** shows it on your screen only.

**Clear** removes the effects of the target, **Clear all** those of the scene and everyone.

### Presets

Ready-made looks: 15 for the scene and 12 for a character. A preset replaces the effects that are on. Click it again to clear them. **Save as preset** keeps the look you made under a name, for every GM of the world. A preset never changes the backdrop itself.

### Studio

With Studio off, players see every change at once. With Studio on, you prepare and only you see it:

- **Show to players** sends everything at once. **Undo** goes back to what players see.
- The small **Players see** screen shows the players' stage. Drag it where you want it.
- Your draft survives a reload. It is kept in your browser only, so players can't read it.
- Opening and closing the stage always works at once, for everyone.

## On the stage

Drag an actor on stage to move them. Click one to open them in the Director. Right-click one for a quick menu: **Spotlight**, **Mirror**, **To front / To back**, **Reset position**, **Action**, **Adjust on stage** and **Take off stage**. Right-click an actor in the Cast list who isn't on stage to bring them on with an entrance just this once.

When someone comes on or leaves, everyone spreads out again from left to right. Each actor keeps their height, size and order; only a sideways drag is temporary.

Each actor remembers their art, name, censor, framing, mirror, color, effects and how they arrive and leave, and comes back the same next time.

## Slow computers

Each person can choose what the stage costs on their computer: **Game Settings > Configure Settings > Character Stage > Stage quality**. It works at once and changes only that person's browser.

- **Automatic** (the usual setting) starts with Full. When the computer can't keep up for five seconds it goes down to Light, and if that is far too slow as well, to Performance. That lasts until the next reload, and a short message says so.
- **Full** shows everything.
- **Light** is less sharp, has fewer particles, no wet glass and no soft focus, and film grain stands still.
- **Performance: characters only** shows the characters, their names, the spotlight and the backdrop as a plain picture. Of the effects only Fade and Silhouette are left, and videos stand still. The graphics card has next to nothing to do.

A GM can use the whole Director with Performance too. The tiles then show plain pictures, and the **Players see** screen is left out.

The first time each person opens a world with this module, a small window asks for this and shows a moving example of every choice. **Open the setup** in the same settings shows it again.

## Nothing moves?

**What you see:** rain, snow and particles are there but frozen, pictures change at once instead of fading, and pressing an **Action** does nothing.

**The likely reason:** animations are switched off on that computer. The stage follows that setting, because some people switch it off to avoid motion sickness. It is about each person's own computer, so one player can see still pictures while everyone else sees them move.

**What to do**, one of these:

- In Foundry: **Game Settings > Configure Settings > Character Stage > Motion > Always move**. This changes the stage only.
- In the system, then reload Foundry:
  - Windows 11: **Settings > Accessibility > Visual effects > Animation effects** on.
  - Windows 10: **Settings > Ease of Access > Display > Show animations in Windows** on.
  - macOS: **System Settings > Accessibility > Display** (or **Motion**) **> Reduce motion** off.

**To check:** press F12 in the browser, open the Console and enter `matchMedia("(prefers-reduced-motion: reduce)").matches`. `true` means that animations are switched off.

**If it says `false`:** look at **Stage quality**. With **Performance** there are no effects at all, and **Automatic** can go down to it on a slow computer. With **Light**, film grain stands still.

**Motion** has three choices: **Follow this computer** (the usual one), **Always move** and **Still pictures**.

## Good to know

- Only GMs control the stage. Players watch.
- Players don't see the stage while no GM is connected, so they are never stuck behind it.
- **Backdrop:** the Backdrop effects and wet glass need one. Without a backdrop the map stays visible behind the characters, darkened, and light, weather, particles and the finish still work. Color fringe, Soft focus, Old film, Old screen and Glitch then change the characters only.
- **Art from other websites:** the new effects need to read the picture, and a browser allows that only if the website sends CORS headers. Otherwise the art is shown plain, above everyone else on the stage. Files on your own Foundry server always work.
- **Video art and backdrops** (webm, mp4) work with every effect.
- Browsers without WebGL2 show a simple version of the stage without the new effects.

## License

The code is under the [MIT License](LICENSE). The pixel art effects are from [pixelfx](https://github.com/patch-gg/pixelfx) (MIT, see `scripts/vendor/pixelfx/`). Made with the help of AI (Claude).

The pictures in this README are not covered by the MIT License. Figures in the pictures: stage costume designs by Wilhelm (William Charles Pitcher, 1858-1925), © Victoria and Albert Museum, London. Backdrops: photos by Dimitri Iakymuk, Mio Ito, Nick Scheerbart and others on [Unsplash](https://unsplash.com/license).

## Tests

`npm test`
