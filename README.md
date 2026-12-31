# Brianna

Ashley Games'ten makine yapma ve tasarım oyunu. Parçaları ızgaraya yerleştir, motorları ayarla, çalıştır ve sür. Tarayıcıda çalışır.

Ana menüde dört mod var: **Klasik mod**, **Lego modu**, **Blok modu** ve **Kaza modu**. Mod düğmesi son makineni açar, yanındaki **Boş başla** aynı modu boş alanla açar.

## Kontroller

| Tuş | İşlev |
| --- | --- |
| 1–9, 0 | Parça seç |
| Sol tık / sağ tık | Yerleştir / sil |
| R | Parçayı döndür |
| V, B, X | Seç (Shift ile birden fazla), boya, sil |
| C, G, Delete | Seçileni kopyala, taşı, sil |
| M | Kopyayı aynala |
| Ctrl + Z, Ctrl + Y | Geri al, yinele |
| Fareyi sürükle, sağ tuşla sürükle, tekerlek | Etrafa bak, kaydır, yakınlaş |
| T | Lego modunda parçayı başka deliğe kaydır |
| Boşluk | Çalıştır, durdur |
| Z | Çalışırken devrilen makineyi düzelt |
| WASD, Q / E, R / F, T / G | Yaparken kamera, çalışırken motorlar |

## Kaza modu

Klasik parçalarla araba yap ve çarptır: sert darbede parçalar kopar, tekerler fırlar. Hazır sahneler Menü > Örnek makineler altında: **Kafa kafaya**, **Kamyon ve araba**, **Yandan çarpma**, **Zincirleme** ve **Duvara**. Alanın önünde bir duvar, solunda beton direkler durur.

- Çarpışacak arabaları Seç aracıyla (V, Shift ile birden fazla) seç ve çalıştır. Seçilenler kendi başına gider, seçilmeyeni sen sürersin.
- **Hız** düğmesi seçili arabaların yola çıkış hızını ayarlar. "motor" seçiliyse motorlarıyla hızlanırlar, yoksa o hızla serbest yuvarlanırlar.
- Sert bir kazada zaman kendiliğinden yavaşlar ve kamera çarpma noktasına döner. Ağır çekim düğmesi her şeyi yavaşlatır.
- Sol üstteki **Hasar** puanı kopan her parça ve eklem için, darbe ne kadar sertse o kadar artar.
- Makinelerim'deki klasik makineler kaza modunda da açılır.

## Parçalar nasıl bağlanır?

- Blok, kiriş ve motor gövdesi değdiği yere yapışır.
- Motorun turuncu mili, önündeki parçayı çevirir.
- Aks ile teker birbirine kilitlenir; bir bloğa ya da kirişe değen uçları serbest döner.
- Kilit, aks, teker ve dişliyi sıkıca tutar: dönüşü bir kirişe aktarır.
- Dişliler, milleri aynı gövdeye bağlıysa birbirini çevirir. Büyük dişli üç kat yavaş ama üç kat güçlü döner.
- Servo bir açıya döner ve orada durur. Piston ileri geri uzar. Yay yükü taşır.
- Direksiyon A / D ile ucundaki parçayı sağa sola çevirir, bırakınca düzelir. Amortisör yük taşır ve sarsıntıyı yutar.
- Top hiçbir şeye yapışmaz.

### Direksiyonlu, süspansiyonlu teker

Gövdenin yanına amortisör koy, ucu aşağı bakar. Altına direksiyonu, onun altına motoru, motorun miline tekeri tak. Dönmeyen tekerde direksiyonu atla. Amortisörün ucu, direksiyon ve motor gövdeye değmemeli, yoksa kilitlenir. Hazır hali: örnek makinelerdeki **Arazi arabası**.

## Lego modu

Ana menüdeki **Lego modu** gerçek LEGO parçalarıyla çalışır: klasik tuğlalar, plakalar, delikli tuğlalar ve Technic. Bir kare 8 mm'dir, tuğlalar 9,6 mm, plakalar 3,2 mm'lik gerçek yüksekliğindedir, bu yüzden burada tutan her şey masada da tutar.

- Tuğlalar ve plakalar çıtçıtlarından üst üste geçer, yan yana durunca yapışmaz.
- Delikli tuğlalar iki dünyayı birleştirir. Bir tuğla ve iki plaka tam iki delik aralığı eder.
- Kirişler değince yapışmaz. İki deliği üst üste getir, içinden pim ya da aks geçir.
- Deliğe tıklarsan pim ya da aks girer, pime ya da aksa tıklarsan parça ona takılır. R yönü, T deliği değiştirir.
- Aks yuvarlak delikte döner, artı delikte kilitlenir. Döner pim menteşe olur, iki döner pim sabitler.
- Dişliler gerçek diş sayılarıyla çalışır: 8 ile 24 diş üç kat, 8 ile 40 diş beş kat güç verir.
- Seçili parçanın numarası ile BrickLink ve LEGO.com bağlantısı ekranda görünür. Menüdeki **Gerçek parça listesi** makinenin tamamını listeler.

Parça şekilleri [LDraw](https://www.ldraw.org) kütüphanesinden gelir (CC BY 4.0, yazarlar: `assets/lego-authors.txt`). Yeni parça eklemek için: `js/lego.js` dosyasına yaz, sonra `node tools/lego-meshes.mjs <ldraw klasörü>` çalıştır.

LEGO®, LEGO Group'un tescilli markasıdır. Bu oyun LEGO Group tarafından desteklenmez ya da onaylanmaz.

## Blok modu

Düz bloklar: küp, uzun blok, tahta, silindir, rampa, çatı, kemer ve domino. Her biri ahşap, taş, buz ya da lastikten olabilir: taş ağır, buz kaygan, lastik zıplar ve kaymaz. Hiçbiri diğerine yapışmaz, yapıyı yalnızca ağırlığı ayakta tutar. **Çalıştır** deyince dengesiz olan devrilir. Çalışırken tıkladığın ya da dokunduğun yere top fırlatılır, WASD ile gezilir. Basılı tutunca top iki kata kadar hızlı gider. Normal, küçük, gülle ve zıplayan top 1–4 tuşlarıyla da seçilir. F ağır çekimi açar. En çok 30 top kalır, sonra en eskisi kaybolur.

## Paylaşma ve yedekleme

**Makinelerim** penceresinde:

- **Bu makinenin kodunu kopyala**, ekrandaki makineyi `BR1-` ile başlayan bir metne çevirir. Alan kişi kodu kutuya yapıştırıp **Koddan aç** düğmesine basar.
- **Dosyaya aktar**, kayıtlı makinelerin tamamını indirir. **Dosyadan yükle** onları geri ekler, var olan kayıtların üzerine yazmaz.

## Alan boyutu

Menüdeki **Alan boyutu** kaydırıcısı yapım alanını 21x21 ile 121x121 kare arasında ayarlar. Her mod kendi boyutunu hatırlar. Alan, üstündeki makineden küçük olamaz.

## Yerelde çalıştırma

Windows'ta `Brianna.bat` dosyasına çift tıkla (Node.js gerekir). Diğer sistemlerde: `node tools/serve.mjs --no-open`, sonra http://localhost:5173.

Testler: `node --test`

Fizik: [Rapier](https://rapier.rs) 0.21.0 (Apache 2.0, `vendor/`).

© Ashley Games
