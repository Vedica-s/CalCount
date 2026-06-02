"""
Phase 1 - Phase 6: Food Detection & Calorie Estimation Training Pipeline
Run this in Google Colab (T4 GPU).
"""
import tensorflow as tf
import tensorflow_datasets as tfds
import matplotlib.pyplot as plt
import numpy as np
import os

print(f"TensorFlow Version: {tf.__version__}")
gpu = len(tf.config.list_physical_devices('GPU')) > 0
print("GPU is", "available" if gpu else "NOT AVAILABLE")

# ==========================================
# PHASE 2: Data Loading & Preprocessing
# ==========================================
IMG_SIZE = (224, 224)
BATCH_SIZE = 32

def preprocess_image(image, label):
    image = tf.image.resize(image, IMG_SIZE)
    # MobileNetV2 expects pixel values in [-1, 1]
    image = (image / 127.5) - 1.0
    return image, label

print("Loading Food-101 Dataset...")
(food101_train, food101_val), info = tfds.load(
    'food101',
    split=['train[:80%]', 'train[80%:]'],
    as_supervised=True,
    with_info=True
)
num_classes = info.features['label'].num_classes

train_ds = food101_train.map(preprocess_image, num_parallel_calls=tf.data.AUTOTUNE)
val_ds = food101_val.map(preprocess_image, num_parallel_calls=tf.data.AUTOTUNE)

data_augmentation = tf.keras.Sequential([
  tf.keras.layers.RandomFlip('horizontal'),
  tf.keras.layers.RandomRotation(0.2),
  tf.keras.layers.RandomZoom(0.2),
])

train_ds = train_ds.cache().shuffle(1000).batch(BATCH_SIZE).prefetch(buffer_size=tf.data.AUTOTUNE)
val_ds = val_ds.batch(BATCH_SIZE).prefetch(buffer_size=tf.data.AUTOTUNE)

# ==========================================
# PHASE 3: Model Building
# ==========================================
print("Building MobileNetV2 Model...")
base_model = tf.keras.applications.MobileNetV2(
    input_shape=IMG_SIZE + (3,),
    include_top=False,
    weights='imagenet'
)
base_model.trainable = False

inputs = tf.keras.Input(shape=IMG_SIZE + (3,))
x = data_augmentation(inputs)
x = base_model(x, training=False)
x = tf.keras.layers.GlobalAveragePooling2D()(x)
x = tf.keras.layers.Dropout(0.2)(x)
outputs = tf.keras.layers.Dense(num_classes, activation='softmax')(x)

model = tf.keras.Model(inputs, outputs)
model.summary()

# ==========================================
# PHASE 4: Training
# ==========================================
model.compile(
    optimizer=tf.keras.optimizers.Adam(learning_rate=0.001),
    loss=tf.keras.losses.SparseCategoricalCrossentropy(),
    metrics=['accuracy']
)

callbacks = [
    tf.keras.callbacks.EarlyStopping(patience=3, restore_best_weights=True),
    tf.keras.callbacks.ModelCheckpoint('calcount_food_model.keras', save_best_only=True),
    tf.keras.callbacks.ReduceLROnPlateau(monitor='val_loss', factor=0.2, patience=2)
]

print("Starting Initial Training (Head Only)...")
history = model.fit(
    train_ds,
    validation_data=val_ds,
    epochs=10, 
    callbacks=callbacks
)

# ==========================================
# PHASE 5: Fine-tuning
# ==========================================
print("Unfreezing base model for fine-tuning...")
base_model.trainable = True

# Freeze bottom 100 layers
for layer in base_model.layers[:100]:
    layer.trainable = False

model.compile(
    optimizer=tf.keras.optimizers.Adam(learning_rate=1e-5),
    loss=tf.keras.losses.SparseCategoricalCrossentropy(),
    metrics=['accuracy']
)

print("Starting Fine-Tuning...")
fine_tune_epochs = 10
total_epochs =  10 + fine_tune_epochs

history_fine = model.fit(
    train_ds,
    validation_data=val_ds,
    initial_epoch=history.epoch[-1],
    epochs=total_epochs,
    callbacks=callbacks
)

# ==========================================
# PHASE 6: Evaluation
# ==========================================
print("Generating Evaluation Plots...")
acc = history.history['accuracy'] + history_fine.history['accuracy']
val_acc = history.history['val_accuracy'] + history_fine.history['val_accuracy']
loss = history.history['loss'] + history_fine.history['loss']
val_loss = history.history['val_loss'] + history_fine.history['val_loss']

plt.figure(figsize=(8, 8))
plt.subplot(2, 1, 1)
plt.plot(acc, label='Training Accuracy')
plt.plot(val_acc, label='Validation Accuracy')
plt.legend(loc='lower right')
plt.title('Training and Validation Accuracy')

plt.subplot(2, 1, 2)
plt.plot(loss, label='Training Loss')
plt.plot(val_loss, label='Validation Loss')
plt.legend(loc='upper right')
plt.title('Training and Validation Loss')
plt.savefig('evaluation_plot.png')
print("Saved evaluation_plot.png")
