# 🚀 Arduino MPU6050 Roket Uçuş Simülasyonu

Bu proje, bir **Arduino Uno** ve **MPU6050** (İvmeölçer ve Jiroskop) sensörü kullanarak gerçek zamanlı verilerle çalışan, tarayıcı tabanlı bir **3D Roket Uçuş Simülasyonu** oluşturmayı amaçlamaktadır.

---

## 🛠️ 1. Donanım ve Bağlantılar

Projede kullanılan temel donanımlar ve bağlantı şeması şu şekildedir:
*   **Arduino Uno:** Sistemin beyni, verileri okur ve işler.
*   **MPU6050:** 6 Eksenli hareket sensörü. Hareketi (ivme) ve dönüşü (jiroskop) algılar.

**Bağlantı Şeması:**
*   `VCC` -> Arduino `5V`
*   `GND` -> Arduino `GND`
*   `SDA` -> Arduino `A4` (veya özel SDA pini)
*   `SCL` -> Arduino `A5` (veya özel SCL pini)

---

## 🧠 2. Yazılımın Arkasındaki Matematik ve Fizik

Sensörden gelen veriler olduğu gibi kullanıldığında çok "gürültülü" (titrek) olur ve gerçekçi bir uçuş simülasyonu için yetersizdir. Bu sorunu çözmek için çeşitli matematiksel filtreler ve fizik kuralları uyguladık:

### A. Kalman Filtresi (Gürültü Temizleme)
Sensörün okuduğu ham değerler çok fazla titreşim içeriyordu. **Kalman Filtresi**, ivmeölçerden gelen "uzun vadeli güvenilir" açı bilgisi ile jiroskoptan gelen "kısa vadeli hızlı tepki veren" açı bilgisini harmanlayarak **mükemmel derecede pürüzsüz ve stabil** Pitch (Yunuslama) ve Roll (Yuvarlanma) açıları elde etmemizi sağladı.

### B. Yerçekimi Kompanzasyonu (Gerçek İvme)
İvmeölçer her zaman Dünya'nın yerçekimini (1g) de ölçer. Roketin *gerçekten* kendi itiş gücüyle mi ivmelendiğini yoksa sadece yere doğru mu durduğunu anlamak için, Kalman filtresiyle bulduğumuz açıları kullanarak yerçekimi etkisini formülden sildik.
Geriye kalan değere **"Net İvme (Linear Acceleration)"** adını verdik.

### C. Uçuş Fiziği ve İntegrasyon
JavaScript (Dashboard) tarafında küçük bir fizik motoru yazdık:
*   **Hız (Velocity):** Net ivmeyi zamanla çarparak (Euler integrasyonu) roketin hızını buluyoruz.
*   **İrtifa (Altitude):** Hızı da zamanla çarparak roketin yerden ne kadar yükseldiğini buluyoruz.
*   **Sürtünme (Drag) ve Kütle (Mass):** Gerçekçi olması için havanın sürtünme kuvvetini hesaba kattık. Ayrıca roket ateşlendiğinde tıpkı gerçek hayattaki gibi yakıt harcayarak kütlesi azalıyor.

---

## 💻 3. Dashboard ve Görselleştirme (Web Arayüzü)

Projenin en eğlenceli kısmı, verileri canlı olarak görebildiğimiz kontrol panelidir. Herhangi bir ekstra programa ihtiyaç duymadan, doğrudan **Google Chrome** üzerinden çalışır.

### Web Serial API
Tarayıcının doğrudan bilgisayarın USB portuna (COM Port) bağlanarak Arduino'dan saniyede 50 kez veri çekmesini sağlayan modern bir teknolojidir.

### Three.js ile 3D Simülasyon
Dashboard'un ortasında **Three.js** kütüphanesi ile tamamen kodla çizilmiş 3D bir roket bulunur.
*   Roket, elinizdeki sensörü (MPU6050) nasıl eğerseniz eşzamanlı olarak o yöne eğilir.
*   **Fırlatma:** Sensörü aniden yukarı doğru ivmelendirdiğinizde sistem bunu bir ateşleme olarak algılar.
*   **Alev Efekti:** Ateşleme fazında, motor nozülünden çıkan alev ve dumanları simüle eden bir **Parçacık Sistemi (Particle System)** devreye girer.

### Dinamik Grafikler
Alt kısımda bulunan grafikler, verilerin "Ham (Filtresiz)" hali ile "Kalman Filtreli" hali arasındaki farkı görmenizi sağlar. Böylece uyguladığımız matematiğin ne kadar işe yaradığını kendi gözlerinizle test edebilirsiniz.

---

## 🎯 4. Nasıl Çalıştırılır?

1.  Arduino'yu bilgisayarınıza bağlayın.
2.  VS Code (PlatformIO) üzerinden kodu Arduino'ya yükleyin.
3.  Tarayıcınızdan `dashboard/index.html` dosyasını açın (veya yerel sunucu ile `http://localhost:8080` üzerinden bağlanın).
4.  Ekranda çıkan **"Bağlan"** butonuna tıklayıp Arduino'nun takılı olduğu COM portunu seçin.
5.  Roketinizi elinize alın ve fırlatmaya başlayın!
