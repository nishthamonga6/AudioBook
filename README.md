# VoxBook

Upload a PDF, Word file or spreadsheet and listen to it as an audiobook, with different voices for the narrator, female and male speakers, paced by the mood of each scene.

Next.js (App Router), TypeScript, Tailwind CSS, MongoDB with Mongoose. No other backend.

## Run it on your computer

You need Node.js 22.3 or newer and a MongoDB database (installed locally, or a free one at mongodb.com/atlas).

1. `npm install`
2. `cp .env.example .env.local`, then fill in the two required values (skip this if `.env.local` is already there):
   - `MONGODB_URI`: the example value works for a local MongoDB
   - `JWT_SECRET`: run `openssl rand -base64 48` and paste the result
3. `npm run dev`
4. Open http://localhost:3000, sign up and upload a file.

The app works without any AI keys. Each key you add makes it better:

| Key | Without it | With it |
| --- | --- | --- |
| `GEMINI_API_KEY` or `OPENAI_API_KEY` | Word rules guess the speaker and mood | An AI reads the scene. Chapters done by rules are upgraded the next time you open them |
| `ELEVENLABS_API_KEY` | Free expressive voices made on your computer (Kokoro), or basic device voices where that is not possible | ElevenLabs studio voices, for whoever picks them under Voices. The key needs the Text to Speech permission; one that does not work is ignored. If credits run out mid-chapter, the browser voices take over |

Restart the server after changing `.env.local`. Text of books is sent to those companies only for people who said yes to it (`User.aiConsent`, `lib/ai-consent.ts`); everybody is asked in the reader and can change it under Account.

## Put it online with Vercel

1. Create a free cluster on MongoDB Atlas. Make a database user, and under Network Access allow `0.0.0.0/0` (Vercel has no fixed address, so use a strong password).
2. Push this folder to a GitHub repository. `.env.local` is ignored by git; keep it that way.
3. On vercel.com choose Add New, Project, and import the repository. The default settings are right.
4. Under Environment Variables add `MONGODB_URI` (the Atlas address, ending in `/voxbook`), a new `JWT_SECRET`, and any AI keys.
5. Deploy.

Files can be up to 25 MB. Vercel does not accept requests over 4.5 MB, so files over 3 MB are sent in pieces, kept in MongoDB for a moment and joined on the server.

Only share https://voxbook-rho.vercel.app. Vercel also gives every update its own address with random letters in it, which stays frozen at that version forever.

## Voices and feeling

The kind of voices, the male voice and each book's cast are stored in the account (`User.voice`, `Book.cast`, `/api/voices`), so every device uses the same ones; `localStorage` only holds a copy for offline use. Voices have fixed IDs (`lib/player/cast.ts`). A recording remembers its cast, and is outdated when the book's cast changes.

The player's Voices menu has up to three choices: **Expressive** (free, needs a computer with WebGPU, such as a recent Chrome or Edge; a 325 MB download the first time), **ElevenLabs** (with a key) and **Basic** (the device's own voice). Expressive lines are directed one by one: the mood and words like "she whispered" change the delivery, loudness and speed. Under Ambience, **Match the scene** plays quiet music for the current mood.

The Kokoro library is copied from `node_modules/kokoro-js/dist/kokoro.web.js` to `public/vendor`. If `public/models/kokoro.onnx` exists (it is on this computer, but not in git because of its size), the voices need no download at all. Otherwise the browser fetches the model from Hugging Face once, and the basic voice reads until it is there.

### Full cast

`lib/analysis/characters.ts` finds everybody who speaks by name, without AI, when a book is added. Each gets a voice on the Cast page (`/library/[id]/cast`, from the player's Voices menu), stored in `Book.characters`. The character's voice reads their quotes and the narrator reads everything else, including quotes where the speaker is unclear. Books from before this keep their old voices until **Give every character a voice of their own** is switched on. `Chapter.speakers` lists who speaks in a chapter, so changing one voice only makes the recordings outdated where that person speaks.

## The same sound on every device

Phones cannot run the expressive voices reliably. On a computer, **Record for all devices** (above each chapter) makes the chapter once and stores it as an MP3 with the chapter (`lib/player/maker.ts`, `lib/player/recording.ts`, `models/AudioPiece.ts`). Every device plays that file first. Without one, a computer makes the voices live and other devices use Basic, with a message (`lib/player/choose.ts`). It is a 32 kbps mono MP3, about 0.24 MB a minute. Each account can keep 350 MB, and recording stops for everybody when the whole database reaches 450 of its 512 MB (`lib/upload-limit.ts`). The Saved page shows what is used and deletes it. The MP3 encoder is lamejs (LGPL-3.0).

A computer records the open chapter and the next few by itself once its voices are loaded; **Stop** turns that off. Recordings belong to one account, so the phone must be logged in with the same one. Without a recording a phone can play with its own voice, and says how to get the real ones. Pages left open reload themselves when a new version is online (`lib/fresh.ts`). Raise `ACTING` in `lib/player/direction.ts` when the acting changes, and old recordings are made again.

## On phones and without internet

VoxBook can be installed from the browser's menu (on an iPhone: Safari, Share, Add to Home Screen). Recorded chapters have a **Save offline** button, and the Saved page plays them without internet. `public/sw.js` keeps that page on the device, `lib/player/offline.ts` keeps the chapters and sends your place to the server later. Logging out removes saved chapters from the device.

Lock screen controls work for recorded and expressive voices, not for the Basic voice.

## Words

Tapping a word opens its meaning above the bookmark tools. `/api/dictionary` asks dictionaryapi.dev, then Wiktionary; both are free, need no key and get only the single word. Answers are kept in `Definition` and shared. Saved words are in `Word` and on the My words page (`/words`). "Hear it" uses the device's American voice.

## Series

`lib/series.ts` reads "Book 2 of ..." out of a title and knows the series on Discover; the shelf button on each book changes it (`Book.series`). Books of one series stand together in the library, and the last chapter offers the next part.

## Pick for me

`/pick` asks for a mood and 15, 30 or 60 minutes and suggests one book (`lib/pick.ts`): started books first, then the library, then Discover, with the chapters that fit.

## Cinema, Drive and Bedtime

Three full-screen modes on top of the same player (`components/Modes.tsx`), so nothing stops when one opens, and they work offline. Bedtime (`components/useBedtime.ts`, `lib/player/bedtime.ts`) turns volume and speed down over the last five minutes and stops; `Book.asleep` keeps the place where that began until the reader has answered. An iPhone does not let a page change the volume, so there only the speed goes down and the background sound gets quieter.

The background sounds in `public/ambient` are made by `scripts/make-ambient.mjs` from noise and sine waves, and are released as CC0 1.0 (public domain).

## Stories

`/write` turns typed or pasted text into a private book (`fileType: "story"`, `lib/story.ts`, `/api/stories`). Editing one keeps the recording, notes and place of every chapter whose text did not change (`lib/story-save.ts`). Drafts stay in `localStorage` until saved or logged out.

## The story so far

**Story so far** in the reader has a recap, questions and a character map. They only get chapters marked as finished (`/api/books/[id]/smart`), so nothing later can slip out. The map is counted from the text without AI (`lib/smart.ts`); the rest asks Gemini or OpenAI on the server, after permission, at most 30 times a day per person. Answers are kept in `SmartAnswer` for 90 days.

## Feelings

A scene has a mood; every line in it also has a feeling (`FEELS` in `lib/types.ts`: fear, anger, harsh, sad, joy, tender, desire and so on) and a strength from 1 to 3. The AI labels them in pieces. When it refuses a piece, that piece is halved until only the refused lines are left, and only those fall back to the word rules in `lib/analysis/feelings.ts`. `lib/player/direction.ts` turns a feeling into speed, loudness, melody and a small change of pitch. Raise `ACTING` in `lib/player/cast.ts` when that changes, so recordings are made again.

Background sound is levelled in `lib/player/ambience.ts` to stay 18 dB below the voice. On a phone with the Basic voice it is off until somebody picks a sound.

## Listening together

The host opens a room from the reader and sends the link (`/together/[code]`, `models/Room.ts`). The code is random and is the only way in; guests also need an account. Pages ask every two seconds where the host is (`lib/together.ts`), so no separate server is needed. Only free books and stories the host says they wrote can be shared (`mayShare`), and that is checked on every request; uploads never. Guests get text and recordings only through the room, and only while it is open. A room ends when the host closes it, or six hours after the host was last there.

## Bookmarks and notes

Tapping a sentence opens a sheet to play from there, bookmark it, highlight it or write a note (`components/MarkSheet.tsx`). Each book has a Notes page with Markdown export. Marks are stored per sentence number (`models/Mark.ts`), which depends only on the chapter's text and `lib/analysis/units.ts`: changing how text is cut there would move existing notes.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` and `npm start` | Production build and server |
| `npm test` | Tests for file parsing, scene detection and voices. With `VOXBOOK_URL=http://localhost:3000` in front it also tests account voices and synced audio on that running copy (it makes test accounts, so use a local one) |
| `npm run typecheck` | TypeScript check |
| `npm run icons` | Redraws the app icons and start-up pictures |
| `npm run ambient` | Rebuilds the ambient sounds and mood music |

## Folders

```
app/
  auth/                    log in and sign up
  upload/                  drag and drop upload
  library/                 bookshelf
  library/[book-id]/       reader and player
  api/auth/                signup, login, logout
  api/upload/              file in, chapters saved
  api/books/[bookId]/      delete a book
  api/chapters/[chapterId]/  save position and completion
  api/analyze-chapter/     scene detection
  api/synthesize/          ElevenLabs audio for one segment
components/                interface parts
lib/
  parsers/                 PDF, DOCX, CSV and XLSX to chapters
  analysis/                splitting, word rules, Gemini and OpenAI
  tts/                     ElevenLabs voices and mood settings
  player/                  playback engine and browser voices
  auth, session, db, ...   shared helpers
models/                    User, Book, Chapter, RateLimit
proxy.ts                   sends signed-out visitors to /auth
public/ambient/            sound loops
tests/
```

## Good to know

- The AI only labels numbered pieces of text (speaker, mood, rate, pause). It never rewrites the book.
- A chapter that mixes sexual content with someone under 18 is not narrated. The check is cautious and can sometimes stop a harmless chapter. Playback carries on with the next chapter. The account setting "I am 18 or older, allow mature books" (`User.mature`, `/account`) is separate and does not change this check: it is off at first and asked once, at the first mature chapter. If the AI refuses to label a chapter for any other reason, the word rules cast it and it plays.
- `xlsx` is installed from the SheetJS site, because the copy on npm is old and has known security problems.
- Scanned PDFs contain pictures, not text, so they cannot be read.
