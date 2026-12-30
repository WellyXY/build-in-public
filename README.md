# Build in Public

Finish something big, and a draft post for X is waiting for you in Orca.

The plugin watches the tasks your Orca bots finish and the releases of your GitHub projects. When one is big enough to interest people, your own Claude Code writes a short post about it. You read it, change it if you like, and press **Open X**. X opens with the words filled in, and you press Post there. The plugin has no way to post by itself.

This is an unofficial community plugin. It isn't made or endorsed by the Orca team or by X.

![A draft waiting in the panel](images/cover.png)

The app, the draft and the video in the picture are made up.

## Who it is for

People who build a product with Orca and want to tell others about it, but never get round to writing the post.

## What it does

- **Picks only big things.** Small fixes, new settings and internal work get no post. Several small changes to the same project in one week can become one post together.
- **Checks the draft against your notes.** A second AI reads it next to your notes, and corrects or removes what they don't say.
- **Holds back private things.** Fixed rules look for keys, passwords, email addresses, file paths, computer names, phone numbers, private project names and words you list. Then an AI reads the post once more. If either finds something, there is no Open X button until you fix it. This can still miss something, so read every draft before you post it.
- **Doesn't flood you.** If you already posted twice in a week, it suggests a later day for the next one.
- **Makes a short video, when there is something real to show.** It looks for screenshots that anyone can see without signing in: on the page of the change, in the release notes and on the project's front page on GitHub. For a finished task it also uses the pictures attached to that task. It moves and enlarges them under a few words from your post, and never draws a screen that doesn't exist. It tries to leave out screenshots with made-up data, but it can't always tell.
- **Plays it in the draft.** The video has no sound, unless you name a music file of your own, see [Music](#music).
- **Looks at the video before you do.** Private things in the screenshots are covered: email addresses, customers, file paths, computer names and people. One kind of name can stay: accounts that already stand in a public screenshot of the very project your post links to. The draft tells you how many. A second AI then looks through the finished video, one picture for every second. When two scenes are alike, one is taken out.
- **Says so when there is no video.** Many updates have no fitting screenshot. Then you get one picture, or only the words and the reason.
- **Takes your own video instead.** Press **Use my own video** and choose an MP4 of up to 50 MB.
- **Keeps a first reply.** Under **Edit** you can write a reply that goes below your post. It is checked together with the post.

## Install

You need:

- Orca 1.4.300 or later.
- [Claude Code](https://claude.com/claude-code), installed and signed in on the same computer. It writes the drafts and uses your own plan or account.
- For videos and pictures: [ffmpeg](https://ffmpeg.org) and [Chrome Headless Shell](https://developer.chrome.com/blog/chrome-headless-shell), see below.
- Optional: the [GitHub CLI](https://cli.github.com), signed in with `gh auth login`. Without it only public projects can be watched.

To install both tools for videos on a Mac, with [Homebrew](https://brew.sh) and [Node.js](https://nodejs.org):

```sh
brew install ffmpeg
npx @puppeteer/browsers install chrome-headless-shell@stable --path ~/.cache/puppeteer
```

Keep the `--path` part: without it the browser lands in the folder you are in, and the plugin doesn't find it. The plugin looks in `~/.cache/puppeteer`, `~/.cache/ms-playwright` and, on a Mac, `~/Library/Caches/ms-playwright`. It doesn't use your everyday Chrome.

Without these tools a post gets a picture at most, and the draft says what is missing. Playing a draft's video and using your own need neither.

**From GitHub, in Orca:** open Settings → Plugins, choose **Add plugin → From a Git URL…**, and enter `https://github.com/WellyXY/build-in-public`.

**From GitHub, in a terminal:**

```sh
orca plugin install WellyXY/build-in-public
```

Orca shows what the plugin can do and prints a command ending in `--approve <fingerprint>`. Run that command to approve the plugin and finish.

**From Orca's community catalog:** open Settings → Plugins, search for "Build in Public", and install it. If the search doesn't find it, the catalog doesn't list it yet; [its page in the directory](https://orca.dev/plugins/wellyxy/build-in-public) shows the status. Install it from GitHub until then.

## Set it up

1. Open **Build in Public** in the right sidebar.
2. Turn on **Write drafts automatically**. It starts off, and until you turn it on nothing is read and no AI is asked. (If Task Cards already wrote drafts on this computer, it keeps the setting you have there.)
3. Under **Settings** on the same page, choose the language of your posts, words that must never appear (such as a client's name), and private projects whose names may appear.
4. Under **Projects to watch**, choose which projects' releases count. Your own are on, other people's are off. The list appears after the first look at GitHub.

Only what you finish after turning it on is looked at.

### The last line of each post

Each post ends with a line such as `@your_product @orca_build #BuildInPublic #macOS`. The plugin adds that line itself; the AI only suggests the last tags.

**`@orca_build`, the account of Orca, is on every post,** because the post was made with a plugin for Orca. There is no setting for it. To leave it out, press **Edit** and delete it.

Under **Settings → Your project's account on X**, type one account per line:

- `@account` if you have one product.
- `Project @account` if you have several. Use the project's name on GitHub.

Leave it empty and only `@orca_build` is there. The plugin never guesses an account.

### Videos

**Make a video for each post**, also under Settings, is on from the start, but nothing is made before you turn on **Write drafts automatically**. Turn it off to get words only.

The video is made in the background and usually takes 10 to 30 minutes. The words are ready before that. Under a draft without one you find **Make a video** or **Try the video again**, and under one you don't like **Make another video**. The old one stays until the new one is good.

#### Music

The plugin brings no music, so its videos are silent. To have music under them, enter the whole path of a music file on your computer under **Settings → Music for your videos**. On a Mac, select the file in Finder and press Option-Command-C to copy its path. MP3, M4A and WAV work, and so does anything else `ffmpeg` can read.

- It counts for videos made from then on. For a draft that already has a video, press **Make another video**; that uses your Claude usage again.
- The music begins at the start of the file, starts over if the file is shorter than the video, and fades out at the end.
- Use only music you have the right to use. The plugin doesn't know whose it is, so if its license asks for the maker's name, write that in the post or the first reply yourself.
- If the file can't be used, the video is made without sound and the draft says so.

#### Like a video you know

Do you want it to look like a video you know? Attach that video to the task in Orca, with "reference" in its file name. Its length, pace and layout are measured; nothing is copied out of it.

## Post it with the video

X's link can carry only words, so you add the video yourself:

1. Play the video in the draft. Check that nothing private is in it.
2. Press **Open X**. The draft now shows the steps. Press **Show file** there, so that you have the video at hand.
3. Press **Open X** in the steps. X opens with the words filled in. Drag the file into the post, wait until it is uploaded, and press Post.
4. If you wrote a first reply, copy it from the draft and post it under your own post.

If you change words that appear in the video, it is made again.

## Turn it off

Turn off **Write drafts automatically**. It stops at once, and drafts already written stay. To stop the plugin itself, turn it off under Settings → Plugins.

## Why it asks for access

**Full access.** Orca runs this plugin's code as a normal program on your computer, so it asks you to trust it with full access. The plugin uses that to:

- **Run `orca`**, only to read: your bots, their tasks with notes, comments and agents' reports, and the list of projects open in Orca.
- **Run `claude`** to choose, write and check posts. The notes of a finished task or release go to Claude through your own Claude Code, in a session with no tools and none of your settings.
- **Run `gh` and `git`**, only to read: releases, changes and repository names from GitHub. Without `gh` it asks `api.github.com` directly. Before a project link may appear in a post, it checks on `github.com` that the project is public.
- **Open the address of your product.** If you use Task Cards and the card of a finished task names the product with its `https` address, the plugin opens that address, without any of your sign-ins, to see whether a stranger can open it. Only then may it stand in the post. If it is a project on GitHub, screenshots are looked for there too. The plugin doesn't open addresses inside a network, pages to sign in, or work documents such as Google Docs, Notion and Figma.
- **Know which words are private:** it reads this computer's name, your login name and your git email address. They are only compared with the draft and are not sent anywhere.
- **Keep the drafts and settings** in `.orca-task-cards/auto-posts` in your home folder.
- **Download public screenshots** from `github.com` and GitHub's own picture addresses, without your sign-in.
- **Read what is attached to a finished task**, pictures and a reference video, from Orca's folder of attachments.
- **Read your music file**, if you name one in Settings. Its sound goes into the videos made on this computer. The file, its name and its path are not sent anywhere. Apart from these, it opens no files of yours.
- **Show these pictures to Claude**, through your own Claude Code: the public screenshots, the pictures attached to the task, and still pictures out of the finished video and of a reference video. Claude chooses among them, finds what has to be covered and checks the result. **So a picture you attach to a task is sent to Claude when that task is finished,** even if it isn't used. Turn off **Make a video for each post** if you don't want that.
- **Make videos in the background.** It runs `ffmpeg` and Chrome Headless Shell on this computer. That browser can't reach the internet, and has nothing of your everyday browser.
- **Keep your own video**, if you choose one, as a copy in the same folder as the drafts. It isn't sent anywhere, and nobody checks it for private things.
- **Show you a file.** Only when you press Show file, it opens the folder of that video or picture.

**See when agents change status** (`agent:read`). It looks for finished work soon after an agent stops, instead of asking Orca all the time.

**Opening x.com.** Orca asks you the first time you press Open X.

The plugin has no tracking and no server of its own. When Claude doesn't answer in time, it also checks whether `api.anthropic.com` can be reached at all.

## What it costs

The plugin is free. The questions it asks count toward your Claude usage: at most 6 to write one post. It begins nothing new once about 40 questions have been asked in a day. What is already under way and the checks of your own edits can go past that, up to 100 a day in all.

A video takes about 13 questions, with pictures, so it costs much more of your usage than the words. When the AI sends it back for corrections, it takes more. **It makes at most 2 videos a day,** one at a time. A try that gives no video isn't counted, but it uses questions too, and one post gets at most 3 tries a day. The words are saved first, so a video that fails doesn't lose them.

## With Task Cards

Task Cards can write the same drafts. Both plugins use the same folder, so with both installed you still get one draft for each thing, and one switch and one daily limit for the two. A change in one shows in the other.

## Remove it

Uninstall it under Settings → Plugins, or find its key with `orca plugin list` and run:

```sh
orca plugin uninstall <key>
```

Your drafts, videos and settings stay until you delete them. If you use Task Cards, its drafts are the same ones.

```sh
rm -rf ~/.orca-task-cards/auto-posts
```

## Known limits

- It has been tried on macOS only.
- It writes for X only, up to 280 characters, one post at a time and no threads.
- It names your product only when your notes do. If a draft leaves the name out, it says so.
- It can't tell whether you posted. It asks you when you come back.
- Orca stops plugins that have been idle for a while. A new release may be noticed only after an agent has worked or you open the panel.
- Only projects on GitHub can be watched for releases. Work on other projects is noticed through finished tasks.
- Not every post gets a video. It depends on which screenshots there are.
- The AI can't hear. If you add music of your own, listen to the video before you post it.
- The AI doesn't always decide the same way: the same release may get a post one time and be found too small another time.
- What covers private things can miss something. Watch the video before you post it.
- Videos and pictures of a post are deleted about a month after you posted or skipped it.
- Some names of fields in the code are in Chinese. They belong to the notes that Task Cards writes, which this plugin can read. You don't need them.

## Contributing

Pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to try your change in Orca and send it.

## License

The code is under the MIT License, see [LICENSE](LICENSE).

The letters of the videos, `media/Inter.woff2`, are Inter by The Inter Project Authors, under the SIL Open Font License 1.1. See [media/CREDITS.md](media/CREDITS.md).
