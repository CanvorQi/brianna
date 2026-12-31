# Brianna yol haritası

Son güncelleme: 31 Aralık 2026. İlk üç aşama bitti, sırada 4. aşama var.

## Biten aşamalar

- [x] **1. Prototip:** blok, kiriş, motor, aks ve tekerle sürülebilen araba
- [x] **2. Yapım araçları:** döndürme, boyama, çoklu seçim, kopyalama, taşıma, aynalama, geri alma, yineleme, "Makinelerim" kayıtları, oyuna özel simge
- [x] **3. Makineler:** dişli, büyük dişli, kilit, servo, piston, yay, top; örnek vinç, mancınık ve asansör
- [x] **Lego modu:** klasik LEGO tuğlaları, plakalar, delikli tuğlalar ve Technic parçaları (kiriş, pim, aks, dişli, bağlantı, teker, motor), BrickLink ve LEGO.com bağlantıları, parça listesi, üç örnek makine
- [x] **Geniş alan:** yapım alanı 65x65 kare, menüden mod başına 21x21 ile 121x121 arasında ayarlanır; çevredeki sürüş alanı da büyüdü

## 4. aşama: Araçlar

Servo ve yay hazır olduğu için direksiyon ve süspansiyon yeni parça gerektirmeden kurulabilir. Önce bunu dene, yalnızca eksik kalırsa parça ekle.

- [ ] **Direksiyon:** servoyu A / D tuşlarına ve "Bırakınca başa dönsün" ayarına bağlayarak ön tekerleri döndür
- [ ] **Süspansiyon:** tekeri motoruyla birlikte yayın ucuna tak; yayın sertliğini ve sönümünü araba ağırlığına göre ayarla
- [ ] **Örnek araç:** direksiyonlu ve süspansiyonlu bir arazi arabası, örnek makinelere eklensin
- [ ] **Test pisti:** rampalar, tümsekli yol, dar geçit, viraj
- [ ] **Başa dön:** araç devrilince makineyi durdurmadan düzeltme
- [ ] **Testler:** direksiyonlu araba doğru yöne dönüyor, süspansiyon tümsekte tekerleri yerde tutuyor

## 5. aşama: İçerik

- [ ] **Kodla paylaşma:** makineyi kısa bir metne çevir, başkası yapıştırıp açsın. Tarayıcı verisi silinirse yedek işini de görür
- [ ] **İsteğe bağlı görevler:** "topu kutuya taşı", "tümseği aş", "topu en uzağa at". Kaybetmek yok, süre baskısı yok
- [ ] **Daha çok örnek makine**
- [ ] **İlk açılış rehberi:** oyuncu ilk arabasını birkaç adımda kursun

## Brianna'yı farklı kılacak fikirler

Sırası henüz belli değil.

- [ ] **Bubbly Days bağlantısı:** yapılan arabayı kasabada sürme, karakterlerin araca binmesi
- [ ] **Röntgen görünümü:** zorlanan parçaların ve güç akışının renkle gösterilmesi
- [ ] **Yumuşak öğretim:** makine devrilince "ağırlık merkezi çok yukarıda" gibi ipuçları. Kilitli motor, boşta kalan parça ve birbirini çevirmeyen dişli uyarıları şimdiden var

## İlk planda olup henüz yapılmayan parçalar

- [ ] Plaka, köşe bağlantısı
- [ ] Kasnak
- [ ] Pil
- [ ] Mesafe sensörü, zamanlayıcı

## Bilinen eksikler

- [ ] Gerçek telefonda denenmedi, yalnızca tarayıcıda telefon boyutunda bakıldı
- [ ] Çevrimdışı açılış denenmedi. Yalnızca HTTPS'li adreste çalışır
- [ ] Yineleme yalnızca klavyede var, telefonda düğmesi yok
- [ ] Lego modunda konik dişliler yalnızca paralel akslarda birbirini çevirir, dik açıda çevirmez
- [ ] Lego modunda tuğlalar yalnızca dik durur, yan yatırılamaz. Eğimli tuğla, kapı ve pencere henüz yok
- [ ] Uzayan pistonun çubuğu yalnızca görüntü, başka parçalara çarpmıyor

## İlk sürümde olmayacaklar

Çok oyunculu mod, uçak, su fiziği, görsel programlama.

## Her aşamada

- Testler: `node --test`
- Oyunu masaüstü ve telefon boyutunda dene.
- Eski kayıtlar açılmaya devam etmeli. Renk listesine yalnızca sondan ekleme yap, var olan parça adlarını kodda değiştirme.
- Yeni dosyaları `sw.js` içindeki listeye ekle, yoksa çevrimdışı açılmaz.
