# Brianna

Ashley Games'ten makine yapma ve tasarım oyunu. Parçaları ızgaraya yerleştir, motorları ayarla, çalıştır ve sür. Tarayıcıda çalışır.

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
| WASD, Q / E, R / F, T / G | Yaparken kamera, çalışırken motorlar |

## Parçalar nasıl bağlanır?

- Blok, kiriş ve motor gövdesi değdiği yere yapışır.
- Motorun turuncu mili, önündeki parçayı çevirir.
- Aks ile teker birbirine kilitlenir; bir bloğa ya da kirişe değen uçları serbest döner.
- Kilit, aks, teker ve dişliyi sıkıca tutar: dönüşü bir kirişe aktarır.
- Dişliler, milleri aynı gövdeye bağlıysa birbirini çevirir. Büyük dişli üç kat yavaş ama üç kat güçlü döner.
- Servo bir açıya döner ve orada durur. Piston ileri geri uzar. Yay yükü taşır.
- Top hiçbir şeye yapışmaz.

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

## Alan boyutu

Menüdeki **Alan boyutu** kaydırıcısı yapım alanını 21x21 ile 121x121 kare arasında ayarlar. Her mod kendi boyutunu hatırlar. Alan, üstündeki makineden küçük olamaz.

## Yerelde çalıştırma

Windows'ta `Brianna.bat` dosyasına çift tıkla (Node.js gerekir). Diğer sistemlerde: `node tools/serve.mjs --no-open`, sonra http://localhost:5173.

Testler: `node --test`

Fizik: [Rapier](https://rapier.rs) 0.21.0 (Apache 2.0, `vendor/`).

© Ashley Games
