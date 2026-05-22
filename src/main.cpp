#include <Arduino.h>
#include <Wire.h>
#include <MPU6050.h>

MPU6050 mpu;

int16_t ax, ay, az;
int16_t gx, gy, gz;

// ===== Kalman Filter =====
struct KalmanFilter {
  float angle;      // Filtrelenmiş açı
  float bias;       // Jiroskop bias tahmini
  float rate;       // Filtrelenmemiş açısal hız

  // Hata kovaryans matrisi
  float P[2][2];

  // Proses gürültü
  float Q_angle;    // Açı proses gürültüsü
  float Q_bias;     // Bias proses gürültüsü

  // Ölçüm gürültüsü
  float R_measure;
};

KalmanFilter kalmanPitch;
KalmanFilter kalmanRoll;

void kalmanInit(KalmanFilter &kf) {
  kf.angle = 0.0f;
  kf.bias = 0.0f;
  kf.P[0][0] = 0.0f;
  kf.P[0][1] = 0.0f;
  kf.P[1][0] = 0.0f;
  kf.P[1][1] = 0.0f;

  kf.Q_angle = 0.001f;    // Açı proses gürültüsü (küçük = daha yumuşak)
  kf.Q_bias = 0.003f;     // Bias proses gürültüsü
  kf.R_measure = 0.03f;   // Ölçüm gürültüsü (büyük = ivmeölçere daha az güven)
}

float kalmanUpdate(KalmanFilter &kf, float newAngle, float newRate, float dt) {
  // ===== Tahmin (Predict) =====
  // Jiroskop ile açı tahmini güncelle
  kf.rate = newRate - kf.bias;
  kf.angle += dt * kf.rate;

  // Hata kovaryansı güncelle
  kf.P[0][0] += dt * (dt * kf.P[1][1] - kf.P[0][1] - kf.P[1][0] + kf.Q_angle);
  kf.P[0][1] -= dt * kf.P[1][1];
  kf.P[1][0] -= dt * kf.P[1][1];
  kf.P[1][1] += kf.Q_bias * dt;

  // ===== Düzeltme (Update) =====
  // İnovasyon (ölçüm - tahmin farkı)
  float y = newAngle - kf.angle;

  // İnovasyon kovaryansı
  float S = kf.P[0][0] + kf.R_measure;

  // Kalman kazancı
  float K[2];
  K[0] = kf.P[0][0] / S;
  K[1] = kf.P[1][0] / S;

  // Durum güncelle
  kf.angle += K[0] * y;
  kf.bias += K[1] * y;

  // Kovaryans güncelle
  float P00_temp = kf.P[0][0];
  float P01_temp = kf.P[0][1];
  kf.P[0][0] -= K[0] * P00_temp;
  kf.P[0][1] -= K[0] * P01_temp;
  kf.P[1][0] -= K[1] * P00_temp;
  kf.P[1][1] -= K[1] * P01_temp;

  return kf.angle;
}

// Zamanlama
unsigned long prevTime = 0;

void setup() {
  Serial.begin(115200);
  Wire.begin();

  // MPU6050'yi başlat
  mpu.initialize();

  // Bağlantıyı test et
  if (mpu.testConnection()) {
    Serial.println("MPU6050 baglanti basarili!");
  } else {
    Serial.println("MPU6050 baglanti hatasi!");
    while (1);
  }

  // Hassasiyet ayarları
  mpu.setFullScaleAccelRange(MPU6050_ACCEL_FS_2);  // ±2g
  mpu.setFullScaleGyroRange(MPU6050_GYRO_FS_250);  // ±250°/s

  // Kalman filtreleri başlat
  kalmanInit(kalmanPitch);
  kalmanInit(kalmanRoll);

  // İlk açıları ivmeölçerden hesapla
  mpu.getMotion6(&ax, &ay, &az, &gx, &gy, &gz);
  float accelX = ax / 16384.0;
  float accelY = ay / 16384.0;
  float accelZ = az / 16384.0;

  float initPitch = atan2(accelX, sqrt(accelY * accelY + accelZ * accelZ)) * 180.0 / M_PI;
  float initRoll = atan2(accelY, sqrt(accelX * accelX + accelZ * accelZ)) * 180.0 / M_PI;

  kalmanPitch.angle = initPitch;
  kalmanRoll.angle = initRoll;

  prevTime = micros();
  delay(100);
}

void loop() {
  // Ham verileri oku
  mpu.getMotion6(&ax, &ay, &az, &gx, &gy, &gz);

  // Zaman farkını hesapla
  unsigned long now = micros();
  float dt = (now - prevTime) / 1000000.0f;
  prevTime = now;

  // İvme değerlerini g cinsine çevir
  float accelX = ax / 16384.0;
  float accelY = ay / 16384.0;
  float accelZ = az / 16384.0;

  // Jiroskop değerlerini °/s cinsine çevir
  float gyroX = gx / 131.0;
  float gyroY = gy / 131.0;
  float gyroZ = gz / 131.0;

  // İvmeölçerden açı hesapla (gürültülü ama drift yok)
  float accelPitch = atan2(accelX, sqrt(accelY * accelY + accelZ * accelZ)) * 180.0 / M_PI;
  float accelRoll = atan2(accelY, sqrt(accelX * accelX + accelZ * accelZ)) * 180.0 / M_PI;

  // Kalman filtresi uygula (ivme + jiroskop füzyonu)
  float filteredPitch = kalmanUpdate(kalmanPitch, accelPitch, gyroY, dt);
  float filteredRoll = kalmanUpdate(kalmanRoll, accelRoll, gyroX, dt);

  // Yerçekimi kompanzasyonu (Linear Acceleration)
  // Pitch ve Roll açılarını radyana çevir
  float pitchRad = filteredPitch * M_PI / 180.0;
  float rollRad = filteredRoll * M_PI / 180.0;

  // Dünya eksenindeki yerçekimi vektörünün sensör eksenine izdüşümü (1g)
  float gravityX = -sin(pitchRad);
  float gravityY = sin(rollRad) * cos(pitchRad);
  float gravityZ = cos(rollRad) * cos(pitchRad);

  // Net ivmeyi hesapla (Lineer ivme)
  float linearAccelX = accelX - gravityX;
  float linearAccelY = accelY - gravityY;
  float linearAccelZ = accelZ - gravityZ;

  // Sıcaklık
  float temp = mpu.getTemperature() / 340.0 + 36.53;

  // JSON formatında gönder
  Serial.print("{\"ax\":");
  Serial.print(accelX, 3);
  Serial.print(",\"ay\":");
  Serial.print(accelY, 3);
  Serial.print(",\"az\":");
  Serial.print(accelZ, 3);
  Serial.print(",\"gx\":");
  Serial.print(gyroX, 2);
  Serial.print(",\"gy\":");
  Serial.print(gyroY, 2);
  Serial.print(",\"gz\":");
  Serial.print(gyroZ, 2);
  Serial.print(",\"temp\":");
  Serial.print(temp, 1);
  Serial.print(",\"pitch\":");
  Serial.print(filteredPitch, 2);
  Serial.print(",\"roll\":");
  Serial.print(filteredRoll, 2);
  Serial.print(",\"rawPitch\":");
  Serial.print(accelPitch, 2);
  Serial.print(",\"rawRoll\":");
  Serial.print(accelRoll, 2);
  Serial.print(",\"lax\":");
  Serial.print(linearAccelX, 3);
  Serial.print(",\"lay\":");
  Serial.print(linearAccelY, 3);
  Serial.print(",\"laz\":");
  Serial.print(linearAccelZ, 3);
  Serial.println("}");

  delay(20); // ~50 Hz
}