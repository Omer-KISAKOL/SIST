# SIST Monorepo

**SIST** — *Şirket İçi Server Terminali*: Electron masaüstü SSH/SFTP istemcisi, Fastify backend ve Flutter mobil istemci.

## Yapı

```
TerminalSSH/
├── desktop/     Electron + React + ssh2
├── server/      Fastify + PostgreSQL API
├── mobile/      Flutter + dartssh2
├── packages/    Paylaşılan TypeScript paketleri
└── docs/        API ve mimari dokümantasyon
```

## Yerelde kurulum / güncelleme dosyaları (yalnızca geliştirici makinesi)

Masaüstü installer ve OTA feed’i **canlı sunucuda üretilmez**; derleyip kopyalama işi **local** yapılır. Sunucu yalnızca `git pull` ile bu dosyaları alır ([`deploy/README.md`](deploy/README.md)).

**Git Bash veya WSL** ile monorepo kökünden:

```bash
cd desktop
pnpm dist:win
pnpm dist:mac
pnpm dist:linux
cd ..

# desktop/release → server/data/releases/electron + releases.json senkronu
bash scripts/publish-desktop-releases.sh
```

Script şunları yapar:

1. `latest*.yml`, `.exe`, `.blockmap`, AppImage, dmg vb. dosyaları `desktop/release/` içinden `server/data/releases/electron/` klasörüne kopyalar.
2. `pnpm releases:sync` çalıştırır → `server/data/releases.json` sürüm ve indirme URL’leri güncellenir.

Windows’ta yalnızca PowerShell kullanıyorsanız: dosyaları elle `desktop/release` → `server/data/releases/electron` kopyalayın, kökten `pnpm releases:sync` çalıştırın.

Sonra commit + push (LFS) ve canlı sunucuda `deploy/README.md` akışı.

### Git LFS ve GitHub’a push

Kurulum dosyaları (`.exe`, `.blockmap`, `.apk`) **Git LFS** ile izlenir; normal commit ile GitHub 100MB sınırına takılırsınız.

```bash
git lfs install
git lfs pull   # başka makinede clone sonrası
```

Windows’ta uzak depoya göndermek:

1. **Bir kez (yönetici PowerShell):** `.\scripts\enable-ssh-agent.ps1`
2. **Her oturum (gerekirse):** `ssh-add $env:USERPROFILE\.ssh\id_ed25519_second`
3. **Push + LFS:** `.\scripts\git-push-sync.ps1`

`publish-desktop-releases.sh` ve `pnpm releases:sync` **yalnızca local** çalıştırılır; canlıya dosyalar genelde **git push + sunucuda pull** ile gider.


## Geliştirme

### Bağımlılıklar

```bash
pnpm install
```

### Veritabanı

**Container (Docker veya Podman):**

```bash
pnpm db:up
pnpm --filter @terminalssh/server db:migrate
```

Fedora'da Docker yoksa Podman yeterlidir (`podman` kurulu olmalı). İsterseniz:

```bash
sudo dnf install podman podman-compose
# veya docker komutu için: sudo dnf install podman-docker
```

**Container olmadan (yerel PostgreSQL):**

```bash
sudo dnf install postgresql-server postgresql
sudo postgresql-setup --initdb
sudo systemctl enable --now postgresql
bash scripts/db-native-setup.sh
pnpm --filter @terminalssh/server db:migrate
```

### API sunucusu

```bash
pnpm dev:server
```

Varsayılan: `http://localhost:8787`

Paketlenmiş **desktop** ve **Android** istemcileri açılışta bir kez güncelleme kontrolü yapar; sürüm bilgisi `server/data/releases.json` üzerinden sunulur ([`deploy/README.md`](deploy/README.md)).

Canlı API (`188.34.155.223`) girişinde Postgres hatası alırsanız: [`deploy/README.md`](deploy/README.md)

### Masaüstü uygulama

```bash
pnpm dev
```

Geliştirme modunda (`pnpm dev`, `flutter run`) desktop ve mobil **yerel API** (`http://localhost:8787`) kullanır. Paketlenmiş masaüstü (`pnpm dist:`*) ve release mobil derlemeleri **canlı API** (`http://188.34.155.223/sist`) adresine bağlanır.

### Test ve derleme

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

## Hesap ve profil sync

- Kullanıcı kaydı / girişi JWT ile yapılır
- Profil sırları sunucuda AES-256-GCM vault ile saklanır
- SSH trafiği istemciden doğrudan hedef sunucuya gider
- API sözleşmesi: [`docs/api.md`](docs/api.md)



## Mobil

Android geliştirme: [`mobile/README.md`](mobile/README.md)

Flutter SDK kurulu değilse önce [`mobile/README.md`](mobile/README.md) içindeki Fedora kurulum adımlarını izleyin.

```bash
bash scripts/mobile-setup.sh   # Flutter + android/ iskeleti
cd mobile
flutter run
```

## Dağıtım

### Masaüstü (Windows `.exe`, Linux AppImage/RPM, macOS `.dmg`)

Masaüstü uygulama **Electron + electron-builder** ile paketlenir. RDP istemcisi gibi kurulabilir bir uygulama dosyası üretir; SSH trafiği yine doğrudan hedef sunucuya gider, backend yalnızca hesap/profil sync içindir.

**Önkoşul (monorepo kökünden bir kez):**

```bash
pnpm install
pnpm --filter @terminalssh/api-client build
```

**Windows — kurulum** `.exe` **(NSIS installer):**

Windows makinede (veya Linux’ta Wine ile cross-build):

```bash
cd desktop
pnpm dist:win
```

Çıktılar `desktop/release/` altında:

| Dosya | Açıklama |
|-------|----------|
| `SIST Setup x.x.x.exe` | Çift tıkla kurulum sihirbazı (masaüstü + Başlat menüsü kısayolu) |
| `win-unpacked/` | Taşınabilir sürüm (kurulum yapmadan `SIST.exe` çalıştırılabilir) |

Kullanıcıya vermek için genelde `SIST Setup … .exe` dosyasını paylaşın.

OTA ve API feed için derleme sonrası **local** (köke dönüp): `bash scripts/publish-desktop-releases.sh` — ayrıntı: **Yerelde kurulum / güncelleme dosyaları** bölümü (Geliştirme).

**Linux — AppImage veya RPM (Fedora vb.):**

```bash
cd desktop
pnpm dist:linux:appimage   # tek dosya, kurulum gerektirmez
# veya
pnpm dist:linux:rpm        # dnf install ile kurulabilir paket
# veya ikisi birden:
pnpm dist:linux
```

Çıktılar yine `desktop/release/`:

| Dosya | Açıklama |
|-------|----------|
| `SIST-x.x.x.AppImage` | `chmod +x` sonrası doğrudan çalıştırılır |
| `SIST-x.x.x.x86_64.rpm` | `sudo dnf install ./SIST-….rpm` |

**macOS —** `.dmg` **(Mac’te derleyin):**

```bash
cd desktop
pnpm exec electron-builder --config electron-builder.yml --mac
```

Çıktı: `desktop/release/SIST-x.x.x.dmg`

**Notlar:**

- İlk paketlemede ikonlar otomatik üretilir (`pnpm icons` script’i `dist:*` komutlarına dahil).
- Windows `.exe` üretmek için en sorunsuz yol **Windows 10/11 üzerinde** `pnpm dist:win` çalıştırmaktır.
- Linux’tan Windows paketi almak isterseniz Wine ve ek bağımlılıklar gerekebilir; resmi yol Windows ortamıdır.
- Windows ve macOS paketleri GitHub Actions'ta da üretilebilir: `desktop/package.json` sürümünü bir dalda yükseltin, **Actions → Desktop release (Windows + macOS)** iş akışını o dalda çalıştırın. Paketler derlenir, kurulup açılarak denenir ve aynı dala eklenir.
- Paketlenmiş uygulama canlı API adresine (`desktop/shared/constants/api.ts`) bağlanır.

---

### Mobil (Android `.apk`)

Release APK, Flutter ile üretilir. Detaylı geliştirme notları: [`mobile/README.md`](mobile/README.md)

**Önkoşullar:**

```bash
bash scripts/mobile-setup.sh          # Flutter + android/ iskeleti
flutter doctor                        # Android toolchain yeşil olmalı
flutter doctor --android-licenses     # lisanslar kabul edilmiş olmalı
```

**Release APK:**

```bash
cd mobile
flutter pub get
flutter build apk --release
```

Çıktı:

```
mobile/build/app/outputs/flutter-apk/app-release.apk
```

Bu dosyayı Android telefona kopyalayıp yükleyebilirsiniz (bilinmeyen kaynak / “Install unknown apps” izni gerekebilir).

**Daha küçük APK (ABI başına ayrı paket):**

```bash
flutter build apk --release --split-per-abi
```

Çıktı: `app-armeabi-v7a-release.apk`, `app-arm64-v8a-release.apk` vb. — cihaza uygun olanı yükleyin.

**Play Store için (isteğe bağlı):**

```bash
flutter build appbundle --release
```

Çıktı: `build/app/outputs/bundle/release/app-release.aab`

**Fiziksel cihazda test:** Telefon bilgisayarla aynı ağda olmalı; yerel backend için `flutter run --dart-define=API_BASE_URL=http://<bilgisayar-ip>:8787`. Backend: `pnpm dev:server`.
