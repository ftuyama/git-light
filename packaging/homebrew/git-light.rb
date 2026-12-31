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
  depends_on macos: ">= :catalina"

  app "Git Light.app"
end
