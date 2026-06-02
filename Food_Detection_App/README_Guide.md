# Food Detection & Calorie Estimation using Deep Learning
*A Progressive Web App Module for CalCount*

## 🎯 Project Motivation
As dietary habits directly impact health outcomes, accurate nutritional tracking remains a challenge for many individuals. Current solutions often rely on manual data entry, which is tedious and prone to human error, particularly for rich and diverse cuisines like Indian vegetarian food. This project, integrated into the CalCount ecosystem, leverages state-of-the-art Deep Learning (MobileNetV2) to automate food recognition and estimate portion sizes directly from images. By reducing the friction of logging meals, we provide users with seamless, real-time calorie estimations, driving better adherence to health goals and fostering a more engaging, intelligent user experience.

---

## 🚀 Step-by-Step Implementation Guide (Colab Ready)

Below are the exact code blocks to execute in Google Colab (T4 GPU). Ensure you select `Runtime > Change runtime type > T4 GPU` before starting.

### Phase 1: Project Setup
*Goal: Import necessary libraries and verify GPU access for faster training.*

```python
import tensorflow as tf
import tensorflow_datasets as tfds
import matplotlib.pyplot as plt
import numpy as np
import os

print(f"TensorFlow Version: {tf.__version__}")
# Check if GPU is available
gpu = len(tf.config.list_physical_devices('GPU')) > 0
print("GPU is", "available" if gpu else "NOT AVAILABLE")
```

### Phase 2: Data Loading & Preprocessing
*Goal: Load datasets using `tf.data`, build an efficient pipeline (batching & prefetching), and define data augmentations.*

```python
IMG_SIZE = (224, 224)
BATCH_SIZE = 32

# Preprocessing Function
def preprocess_image(image, label):
    image = tf.image.resize(image, IMG_SIZE)
    image = tf.cast(image, tf.float32)
    # MobileNetV2 expects pixel values in [-1, 1]
    image = (image / 127.5) - 1.0
    return image, label

# Loading Food-101 using tensorflow_datasets
print("Loading Food-101 Dataset...")
(food101_train, food101_val), info = tfds.load(
    'food101',
    split=['train[:80%]', 'train[80%:]'], # Using validation split
    as_supervised=True,
    with_info=True
)

# Apply Mapping for Food-101
train_ds = food101_train.map(preprocess_image, num_parallel_calls=tf.data.AUTOTUNE)
val_ds = food101_val.map(preprocess_image, num_parallel_calls=tf.data.AUTOTUNE)

# Data Augmentation Layer (runs on GPU)
data_augmentation = tf.keras.Sequential([
  tf.keras.layers.RandomFlip('horizontal'),
  tf.keras.layers.RandomRotation(0.2),
  tf.keras.layers.RandomZoom(0.2),
])

# Finalizing tf.data pipelines
train_ds = train_ds.cache().shuffle(1000).batch(BATCH_SIZE).prefetch(buffer_size=tf.data.AUTOTUNE)
val_ds = val_ds.batch(BATCH_SIZE).prefetch(buffer_size=tf.data.AUTOTUNE)

# NOTE: For Indian Dataset mapping:
# 1. Mount drive: from google.colab import drive; drive.mount('/content/drive')
# 2. indian_train = tf.keras.utils.image_dataset_from_directory('/content/drive/MyDrive/IndianFood', ...)
# 3. Concatenate datasets: train_ds = train_ds.concatenate(indian_train_processed)
```

### Phase 3: Model Building
*Goal: Setup MobileNetV2 for Transfer Learning by freezing base layers and attaching a custom classification head.*

```python
# Load Base Model
base_model = tf.keras.applications.MobileNetV2(
    input_shape=IMG_SIZE + (3,),
    include_top=False,
    weights='imagenet'
)
base_model.trainable = False  # Freeze base model

# Build Custom Head
inputs = tf.keras.Input(shape=IMG_SIZE + (3,))
x = data_augmentation(inputs)
x = base_model(x, training=False)
x = tf.keras.layers.GlobalAveragePooling2D()(x)
x = tf.keras.layers.Dropout(0.2)(x)
outputs = tf.keras.layers.Dense(101, activation='softmax')(x) # 101 Classes

model = tf.keras.Model(inputs, outputs)
model.summary()
```

### Phase 4: Training
*Goal: Compile model, define smart callbacks, and train the top classification head.*

```python
model.compile(
    optimizer=tf.keras.optimizers.Adam(learning_rate=0.001),
    loss=tf.keras.losses.SparseCategoricalCrossentropy(),
    metrics=['accuracy']
)

# Callbacks
callbacks = [
    tf.keras.callbacks.EarlyStopping(patience=3, restore_best_weights=True),
    tf.keras.callbacks.ModelCheckpoint('calcount_food_detector_v1.keras', save_best_only=True),
    tf.keras.callbacks.ReduceLROnPlateau(monitor='val_loss', factor=0.2, patience=2)
]

# Training Step 1
history = model.fit(
    train_ds,
    validation_data=val_ds,
    epochs=10,
    callbacks=callbacks
)
```

### Phase 5: Fine-tuning
*Goal: Unfreeze upper layers of the base model and train with a very low learning rate.*

```python
base_model.trainable = True

# Freeze bottom 100 layers
for layer in base_model.layers[:100]:
    layer.trainable = False

# Recompile with lower learning rate
model.compile(
    optimizer=tf.keras.optimizers.Adam(learning_rate=1e-5),
    loss=tf.keras.losses.SparseCategoricalCrossentropy(),
    metrics=['accuracy']
)

# Training Step 2 (Fine Tuning)
history_fine = model.fit(
    train_ds,
    validation_data=val_ds,
    epochs=10,
    callbacks=callbacks
)
```

### Phase 6: Evaluation
*Goal: Plot accuracy, generate a confusion matrix, and visualize predictions.*

```python
# 1. Plotting Accuracy & Loss
acc = history.history['accuracy'] + history_fine.history['accuracy']
val_acc = history.history['val_accuracy'] + history_fine.history['val_accuracy']
plt.figure(figsize=(8, 8))
plt.plot(acc, label='Training Accuracy')
plt.plot(val_acc, label='Validation Accuracy')
plt.legend(loc='lower right')
plt.title('Training and Validation Accuracy')
plt.show()

# 2. Confusion Matrix & Top-5 (Conceptual Setup)
# from sklearn.metrics import classification_report, confusion_matrix
# y_true = np.concatenate([y for x, y in val_ds], axis=0)
# y_pred = np.argmax(model.predict(val_ds), axis=-1)
# print(classification_report(y_true, y_pred))
```

### Phase 7: Inference & Calorie Estimation Logic
*Goal: Create an automated function that predicts the label, estimates portion, and derives calorie counts.*

```python
def estimate_portion(image_area, bounding_box_area):
    """Rule-based portion matching: small, medium, large."""
    ratio = bounding_box_area / image_area
    if ratio < 0.25: return "small"
    elif ratio > 0.65: return "large"
    else: return "medium"

def analyze_food_image(model, img_path, img_area, box_area):
    img = tf.keras.utils.load_img(img_path, target_size=IMG_SIZE)
    img_array = tf.keras.utils.img_to_array(img)
    img_array = tf.expand_dims(img_array, 0)
    
    # Needs to match preprocessing
    img_array = (img_array / 127.5) - 1.0 
    
    predictions = model.predict(img_array)
    class_idx = np.argmax(predictions[0])
    confidence = np.max(predictions[0])
    
    portion = estimate_portion(img_area, box_area)
    
    return class_idx, confidence, portion
```

### Phase 8: Basic UI & Testing (Local)
See `app.py` in this folder to run the local Streamlit application:
`pip install streamlit pillow`
`streamlit run app.py`

---

## 🌟 Extension Ideas (Publishable / Research Grade)
1. **Instance Segmentation (Mask R-CNN / YOLOv8):** Shift from classification to segmentation to strictly isolate food components and calculate relative volume for drastically improved portion accuracy.
2. **Depth Camera Integration:** Utilize LiDAR or Depth APIs on modern smartphones to measure real physical scale. This bridges the gap between 2D pixels and 3D volume.
3. **Advanced Diet-Specific Datasets:** Indian vegetarian dishes look remarkably similar (e.g., Dal Makhani vs. Rajma). Collecting user feedback and actively learning on the edge will create a robust, open-source dataset you can publish on Kaggle.
4. **Continual Learning Pipeline:** Implement fine-tuning on the backend server where the system corrects weights based on explicit user corrections on wrong predictions ("No, that's Saag, not Palak Paneer").
5. **Multi-Item Plate Recognition:** Upgrade from classifying one main item to Object Detection (YOLO), where a single Indian Thali image will bound and categorize 5-6 different items (Roti, Dal, Sabzi, Rice, Curd) simultaneously and sum their calories.
