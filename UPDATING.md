# Pushing updates to GitHub (and Render)
1. Unzip the new cv-tosha.zip somewhere temporary. Open the inner `cv-tosha` folder (the one containing server.js).
2. Copy everything in it into your project folder (the one that already contains your hidden `.git` folder). Choose Replace for all files.
3. Open the project folder in VS Code, then Terminal > New Terminal. Check you are in the right place:
   `dir`  (you should see server.js and render.yaml)
4. `git status`  (shows what changed)
5. `git add .`
6. `git commit -m "Describe your update"`
7. `git push`
8. Render rebuilds automatically (Events tab shows progress). Hard refresh the site with Ctrl+Shift+R.

If `git push` is rejected: `git pull --rebase` then `git push`.
Never commit your `.env` file or any API key. They live only in Render > Environment.
