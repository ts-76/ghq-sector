{
  description = "ghq-sector CLI and optional local editor from the published npm distribution";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";

  outputs = { self, nixpkgs }:
    let
      inherit (nixpkgs) lib;
      forSystems = lib.genAttrs [ "aarch64-darwin" "aarch64-linux" "x86_64-linux" ];
      lock = builtins.fromJSON (builtins.readFile ./nix/package-lock.json);
      manifest = builtins.fromJSON (builtins.readFile ./nix/package.json);
      packages = removeAttrs lock.packages [ "" ];
      release = packages."node_modules/ghq-sector";
    in
    assert manifest.dependencies.ghq-sector == release.version;
    assert lock.packages."".dependencies == manifest.dependencies;
    {
      packages = forSystems (system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          # Recreate npm's locked module layout without running lifecycle scripts.
          modulePath = "node_modules/(@[a-zA-Z0-9_-]+/)?[a-zA-Z0-9_][a-zA-Z0-9._-]*";
          unpack = dest: entry:
            assert builtins.match "${modulePath}(/${modulePath})*" dest != null;
            assert lib.hasPrefix "https://registry.npmjs.org/" entry.resolved;
            assert lib.hasPrefix "sha512-" entry.integrity;
            let
              archive = pkgs.fetchurl {
                url = entry.resolved;
                hash = entry.integrity;
              };
            in ''
              mkdir -p "$out/lib/${dest}"
              tar -xzf ${archive} --strip-components=1 -C "$out/lib/${dest}"
            '';
          cli = pkgs.stdenvNoCC.mkDerivation {
            pname = "ghq-sector";
            version = release.version;
            dontUnpack = true;
            dontBuild = true;
            dontPatchShebangs = true;
            nativeBuildInputs = [ pkgs.makeWrapper ];
            installPhase = ''
              ${lib.concatStringsSep "\n" (lib.mapAttrsToList unpack packages)}
              makeWrapper ${pkgs.nodejs_24}/bin/node "$out/bin/gsec" \
                --add-flags "$out/lib/node_modules/ghq-sector/dist/cli/main.mjs" \
                --suffix PATH : ${lib.makeBinPath [ pkgs.ghq pkgs.gitMinimal pkgs.ripgrep pkgs.gh pkgs.gnutar pkgs.gzip ]}
              ln -s gsec "$out/bin/ghq-sector"
            '';
            doInstallCheck = true;
            installCheckPhase = ''
              "$out/bin/gsec" edit --help | grep -- --no-open
              "$out/bin/gsec" --help | grep 'search'
              "$out/bin/ghq-sector" context --help | grep 'context'
              export HOME="$TMPDIR/home" GHQ_ROOT="$TMPDIR/home/ghq"
              repo="$GHQ_ROOT/github.com/example/demo"
              mkdir -p "$repo"
              echo '{"dependencies":{"hono":"4"}}' > "$repo/package.json"
              echo 'new Hono()' > "$repo/app.ts"
              echo '{"ghqRoot":"~/ghq","workspaceRoot":"~/workspace","categories":["apps"],"repos":[{"provider":"github.com","owner":"example","name":"demo","category":"apps"}]}' > ghq-sector.config.json
              "$out/bin/gsec" index
              "$out/bin/gsec" list --dependency hono | grep 'apps/demo'
              "$out/bin/gsec" grep 'new Hono(' | grep 'app.ts'
            '';
            meta = {
              description = "Discover and organize ghq repositories for coding agents";
              mainProgram = "gsec";
              homepage = "https://github.com/ts-76/ghq-sector";
              license = lib.licenses.mit;
            };
          };
        in {
          default = cli;
          ghq-sector = cli;
          gsec = cli;
        });

      checks = forSystems (system: { inherit (self.packages.${system}) ghq-sector; });
    };
}
