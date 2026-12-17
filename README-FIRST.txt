SOUND CHECK - WHAT IS WHAT
==========================
Mac app (talks to the mixer, shows the page on the Mac, also on iPhone/iPad over Wi-Fi)
   Built by the GitHub workflow "Build Mac app". Download it from Actions > the run > Artifacts.
   Start it, type the mixer IP (or  mic  for microphone only, or press Return for the demo).
Phone web app (iPhone, iPad, Android: listens with the phone's own microphone, no mixer)
   Built by the workflow "Publish demo website and phone app". Address: https://YOURNAME.github.io/REPONAME/
   The demo (fake mixer) is at the same address plus /demo/
Xcode app (optional, talks to the mixer from the phone itself)  folder: ios

UPDATING AN EXISTING REPO: upload every file from SoundCheck-repo.zip again (Add file > Upload files), it overwrites the old
ones. Then edit the three files in .github/workflows if they changed (see GITHUB-STEPS.txt). Then run both workflows.
Always upload ALL files together: the files only work as a matching set.
