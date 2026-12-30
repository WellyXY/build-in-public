# Contributing to Build in Public

Pull requests are welcome.

- **Small changes**, such as a bug fix, a typo or clearer wording: open a pull request directly.
- **Bigger changes**, such as a new feature, a new permission or a different layout: [open an issue](https://github.com/WellyXY/build-in-public/issues) first, so we can agree on the idea before you spend time on it.

Three things stay as they are: the plugin never posts by itself, a newly installed plugin does nothing until its switch is turned on, and every question to the AI goes through `tell` in `src/post/index.mjs`, which holds back what the user leaves out.

## Get the code

1. Fork this repository on GitHub.
2. Clone your fork and make a branch:

```sh
git clone https://github.com/<your-name>/build-in-public.git
cd build-in-public
git switch -c my-change
```

There is nothing to build and there are no packages to install.

- `src/worker.mjs` is where the plugin starts. The writing, the checks and the videos are in `src/post`.
- `panel` is what you see.
- `media` is the letters of the videos.
- `test` is the tests.

## Try it in Orca

You need Orca 1.4.300 or later, and Claude Code to see a draft being written.

1. If you already have Build in Public installed, turn it off under Settings → Plugins. Your copy installs beside it, and both use the same drafts and settings, in `~/.orca-task-cards/auto-posts`. Task Cards uses that folder too.
2. Go to **Settings → Plugins → Add plugin → From a folder…**, enter the path of your clone and choose **Install**.
3. Read what the plugin may do and approve it. It runs as a normal program on your computer, with full access.
4. Open **Build in Public** in the right sidebar and turn on **Write drafts automatically**. From then on it uses your own Claude usage.

To see edits as you save them, load your clone under **Settings → Plugins → ⋯ → Development folders…** instead.

## Check your change

Run the checks and the tests in your clone:

```sh
orca plugin validate .
orca plugin check .
orca plugin test .
```

The tests take less than a minute and need nothing but Orca. They use made-up data and a made-up Orca, GitHub and Claude, so they need no account and cost nothing. They have been run on macOS only.

Three of them use a real browser and are skipped unless you name a Chrome Headless Shell. One of these also makes short videos and needs `ffmpeg`. The [README](README.md#install) says how to install one:

```sh
CHROME=/path/to/chrome-headless-shell orca plugin test .
```

If you change how something works, add or update a test:

- `test/post.test.mjs`: what gets a post, how it is written, and the limits.
- `test/post-exclude.test.mjs`: what the user leaves out, and the hours. Nothing of it may reach the AI.
- `test/post-leak.test.mjs`: what is held back as private.
- `test/post-media.test.mjs`: pictures, videos, music and the last line.
- `test/post-worker.test.mjs`: the whole plugin, from a finished task to a post.
- `test/install.test.mjs`: the switch, and which files the page can get.

Use only made-up names, addresses and keys in tests. The tests make only tiny videos of a few words, so if you change how videos are made, make a whole one in Orca and watch it.

## Open a pull request

1. Commit your change and push the branch to your fork: `git push -u origin my-change`
2. On GitHub, open a pull request against `main`.
3. Say what changed, why, and how you tried it. For a visible change, add a screenshot with made-up data.

Keep each pull request to one change. Leave the version number as it is; it changes when a new version is released. Don't add music, sounds or programs: Orca's plugin directory takes no binary files other than PNG, JPEG, WEBP and GIF images and WOFF or WOFF2 fonts.
