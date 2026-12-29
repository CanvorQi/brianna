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

## Yerelde çalıştırma

Windows'ta `Brianna.bat` dosyasına çift tıkla (Node.js gerekir). Diğer sistemlerde: `node tools/serve.mjs --no-open`, sonra http://localhost:5173.

Testler: `node --test`

Fizik: [Rapier](https://rapier.rs) 0.21.0 (Apache 2.0, `vendor/`).

© Ashley Games
