# SIST Elle Güncelleme Kılavuzu

Bu kılavuz, SIST'in **Linux (Fedora)**, **Windows** ve **macOS** masaüstü uygulamasını ve **Android** uygulamasını elle güncellemek içindir.

**Kimler elle güncellemeli?**
- Masaüstü uygulaması güncellemeden sonra **açılmayanlar** (sürüm 2.6.1).
- Bilgisayarında **iki ayrı uygulama** görünenler (eski "TerminalSSH" + yeni "SIST").
- Windows'ta eski **TerminalSSH 2.0.0** kullananlar ve tüm **macOS** kullanıcıları.
- Otomatik güncellemenin çalışmadığı herkes.

**Güncel sürümler:** Masaüstü **2.7.3**, Android **0.3.2**

---

## 1. Linux (Fedora) — RPM ile güncelleme

### Başlamadan önce (yalnızca sunucuları bu bilgisayarda yerel olarak kaydedenler)
Sunucu profillerin hesabına bağlıysa bu adımı atla; giriş yapınca geri gelir. Emin değilsen yine de yedekle:

1. Çalışan eski uygulamada **Ayarlar → Sunucu profilleri → Dışa aktar** de.
2. Dosyayı güvenli bir yere kaydet.

### Adımlar
1. Terminal aç ve dosyayı indir:
   ```bash
   cd ~/Downloads
   curl -LO http://188.34.155.223/sist/releases/electron/SIST-2.7.3.x86_64.rpm
   ```
2. Kur (aynı anda varsa eski SIST sürümünün üstüne yazar):
   ```bash
   sudo dnf install ./SIST-2.7.3.x86_64.rpm
   ```
3. **Eski "TerminalSSH" uygulaması** da kuruluysa kaldır (artık gerekmiyor):
   ```bash
   sudo dnf remove terminalssh
   ```
4. Uygulama menüsünden **SIST**'i aç ve hesabınla **bir kez giriş yap**.

### Kontrol
```bash
rpm -q sist
```
Çıktı `sist-2.7.3-…` olmalı.

### Güncelledikten sonra seni neler bekliyor?
- Yeniden giriş istenir. Hesabına bağlı sunucular ve snippet'ler giriş yapınca gelir.
- Daha önce güvendiğin sunucular için **parmak izi onayı** yeniden sorulabilir. Sunucu adresi tanıdıksa "Güven" de.
- Yalnızca bu bilgisayarda kayıtlı (hesaba bağlı olmayan) profilleri **Ayarlar → Sunucu profilleri → İçe aktar** ile geri yükle.

---

## 2. Linux — AppImage ile (RPM kullanmıyorsan)

```bash
cd ~/Downloads
curl -LO http://188.34.155.223/sist/releases/electron/SIST-2.7.3.AppImage
chmod +x SIST-2.7.3.AppImage
./SIST-2.7.3.AppImage
```
Eski AppImage dosyasını silebilirsin.

---

## 3. Windows — kurulum dosyası ile

1. Tarayıcıda şu adresi aç ve indir:
   **http://188.34.155.223/sist/releases/electron/SIST%20Setup%202.7.3.exe**
2. Dosyayı çalıştır. Uygulama imzalı olmadığı için "Windows kişisel bilgisayarınızı korudu" uyarısı çıkabilir: **Ek bilgi → Yine de çalıştır** de.
3. Kurulum sihirbazını tamamla, **SIST**'i aç ve hesabınla giriş yap.
4. Eski **TerminalSSH** uygulaması kuruluysa **Ayarlar → Uygulamalar** bölümünden kaldır. Yalnızca o bilgisayarda kayıtlı profillerin varsa kaldırmadan önce yedekle.

Sonraki sürümler uygulama açıldığında arka planda iner.

---

## 4. macOS (Apple Silicon: M1 ve sonrası) — DMG ile

1. Tarayıcıda şu adresi aç ve indir:
   **http://188.34.155.223/sist/releases/electron/SIST-2.7.3-arm64.dmg**
2. SIST açıksa kapat. DMG'yi aç ve **SIST**'i **Uygulamalar** klasörüne sürükle; sorarsa **Değiştir** de.
3. Uygulama Apple tarafından onaylı olmadığı için ilk açılışta engellenebilir: **Sistem Ayarları → Gizlilik ve Güvenlik → Yine de Aç** de.

macOS'ta güncelleme kendiliğinden kurulmaz; uygulama yeni sürümü haber verir, DMG'yi bu adımlarla kurarsın. Intel işlemcili Mac'ler için paket yok.

---

## 5. Android — APK ile güncelleme

> **0.2.2 veya daha eski sürüm kuruluysa:** 0.3.0 yeni bir imza anahtarı kullandığı için uygulama içindeki **Güncelle** düğmesi çalışmaz. Önce SIST'i telefondan kaldır, sonra aşağıdaki adımları izle. Hesabına kayıtlı sunucular ve snippet'ler giriş yapınca geri gelir; tema gibi telefondaki ayarlar ve uygulamanın indirdiği dosyalar silinir. Saklamak istediğin dosyaları önce başka yere taşı. Sonraki sürümler kaldırmadan güncellenir.

1. Telefonunun tarayıcısında şu adresi aç ve indir:
   **http://188.34.155.223/sist/releases/android/SIST.apk**
2. İndirme bitince dosyaya dokun.
3. Android "bu kaynaktan uygulama yüklemeye izin ver" diye sorarsa izin ver (tarayıcı veya Dosyalar uygulaması için).
4. **Güncelle** / **Yükle**'ye dokun.
5. Uygulamayı aç; gerekirse hesabınla giriş yap.

0.3.0 ve sonrası kuruluysa üzerine güncellenir, verilerin korunur. Kurulum "çakışma" veya "yüklenemedi" hatası verirse eski uygulamayı kaldırıp APK'yı yeniden kur; sonra giriş yapman yeterli.

---

## Bu sürümde neler yeni?
- **Masaüstü 2.7.3 ve Android 0.3.2:** Kayıtlı bir sunucuyu silince parmak izi de silinir. Aynı adresi başka bir makine için yeniden eklediğinde "Sunucu kimliği değişti" uyarısı yerine normal ilk bağlantı onayı çıkar. Aynı adres ve portu kullanan başka bir kayıt varsa parmak izi korunur.
- **Masaüstü 2.7.2 (Linux, Windows, macOS):** 22 yazı tipi artık uygulamayla birlikte geliyor; **Ayarlar → Terminal** altından seçtiğin yazı tipi açık terminallere hemen uygulanır. Bilgisayarda yüklü olmayan bir ad yazarsan uyarı çıkar.
- **Android 0.3.1:** **Ayarlar → Terminal** altına yazı tipi seçimi ve aynı 22 yazı tipi eklendi.
- **Android 0.3.0:** Terminalde arama, tümünü seçme ve bağlantı açma; yazı boyutu ayarı; bağlı sekmeyi kapatırken onay; sekmeleri yeniden adlandırma ve taşıma geldi. Yoğun çıktıda ekranın donması ve bir sekme kapanınca diğer oturumların sıfırlanması düzeltildi.
- **Masaüstü 2.7.1 (Linux, Windows, macOS):** Bağlı bir sekmeyi kapatırken çıkan onaya "Bir daha sorma" seçeneği eklendi. Onay, **Ayarlar → Terminal → Bağlı sekmeyi kapatırken sor** ile yeniden açılır.
- **Masaüstü 2.7.0 (Linux, Windows, macOS):** Kısayollar Ayarlar'dan değiştirilebilir. Terminale arama, tıklanabilir bağlantılar, yazı tipi ve boyut ayarları geldi; yoğun çıktı daha hızlı işlenir. SFTP'de silme, yeniden adlandırma, yeni klasör, izin değiştirme, klasör aktarımı, ilerleme çubuğu ve iptal eklendi.
- **Masaüstü 2.6.3 (Linux):** Giriş yapılıyken sürekli tekrarlanan profil istekleri durduruldu. Ekranda görünmeyen girdiler (ör. `sudo` parolası) artık komut geçmişine yazılmaz; ilk açılışta eski komut geçmişi bir kez temizlenir. Hesaba kayıtlı özel anahtarlar artık geçici dosyaya yazılmaz.
- **Parolasız bağlantı:** Parolasız veya VPN içinden erişilen sunuculara `root@sunucu-adi` yazarak hızlıca bağlan (**Hızlı bağlan** alanı). Parola ve port yazman gerekmez.
- **Mobil:** SFTP dosya yöneticisi, sunucu operasyonları (süreçler, sunucu bilgisi), özel anahtar ile giriş, terminal kısayol tuşları ve **Türkçe/İngilizce dil seçeneği**.

## Sorun olursa
- Uygulama hâlâ açılmıyorsa terminalden `/opt/SIST/sist` yazıp çıkan hata mesajını ilet.
- İndirme adresine ulaşılamıyorsa VPN bağlantını kontrol et.
