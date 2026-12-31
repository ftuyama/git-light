# typed: strict
# frozen_string_literal: true

cask "git-light" do
  version "1.11.1"
  sha256 "ef03a3d68da0a90ab72e35750ea5c9eb29df38ff7a86100c42f7388a030c256f"

  url "https://github.com/ftuyama/git-light/releases/download/v#{version}/Git.Light_#{version}_aarch64.dmg"
  name "Git Light"
  desc "Graph-first desktop Git client"
  homepage "https://github.com/ftuyama/git-light"

  livecheck do
    url :url
    strategy :github_latest
  end

  depends_on arch: :arm64

  app "Git Light.app"

  postflight_steps do
    # Release DMGs carry a linker-signed binary whose bundle verification fails
    # ("code has no resources but signature indicates they must be present").
    # Re-seal the bundle ad-hoc when needed, then drop the quarantine Homebrew
    # adds so the ad-hoc app can open without Gatekeeper blocking it.
    run "/bin/sh",
        args: ["-c", <<~SH]
          app="{{appdir}}/Git Light.app"
          /usr/bin/codesign --verify --deep --strict "$app" 2>/dev/null ||
            /usr/bin/codesign --force --deep --sign - "$app"
          /usr/bin/xattr -dr com.apple.quarantine "$app" 2>/dev/null || true
        SH
  end
end
