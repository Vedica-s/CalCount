"""
Phase 7 - Inference Script
Contains functions to run predictions on given images, combining model outputs with calorie maps.
"""
import tensorflow as tf
import numpy as np
from PIL import Image
from calorie_map import calorie_map

IMG_SIZE = (224, 224)

class FoodDetector:
    def __init__(self, model_path='calcount_food_model.keras'):
        try:
            self.model = tf.keras.models.load_model(model_path)
            print(f"Model loaded from {model_path}")
        except:
            print("Model not found. Ensure you have trained the model and saved it.")
            self.model = None

    def estimate_portion(self, image_area, box_area):
        """ Rule-based portion matching: small, medium, large. """
        ratio = box_area / image_area
        if ratio < 0.25:
            return "small"
        elif ratio > 0.65:
            return "large"
        else:
            return "medium"

    def analyze_food_image(self, img_path, class_names):
        """
        Takes an image path, runs it through the model, and estimates calories.
        """
        try:
            img = tf.keras.utils.load_img(img_path)
        except Exception as e:
            return {"error": f"Could not load image: {e}"}

        width, height = img.size
        img_area = width * height
        
        # Simulating bounding box area from an Object Detector
        # (Assuming the main food item takes up 40% of the image)
        simulated_box_area = img_area * 0.40
        
        # Preprocessing for MobileNetV2
        img_resized = tf.keras.utils.load_img(img_path, target_size=IMG_SIZE)
        img_array = tf.keras.utils.img_to_array(img_resized)
        img_array = tf.expand_dims(img_array, 0)
        img_array = (img_array / 127.5) - 1.0 
        
        if self.model:
            predictions = self.model.predict(img_array)
            class_idx = np.argmax(predictions[0])
            confidence = np.max(predictions[0])
            pred_class = class_names[class_idx]
        else:
            # Mock behavior if model doesn't exist
            pred_class = "palak_paneer"
            confidence = 0.95

        portion = self.estimate_portion(img_area, simulated_box_area)
        
        # Calorie calculation
        calories = calorie_map.get(pred_class, {}).get(portion, "Unknown")
        
        return {
            "predicted_class": pred_class,
            "confidence": float(confidence),
            "portion_size": portion,
            "estimated_calories": calories
        }

if __name__ == "__main__":
    # Example usage for testing
    detector = FoodDetector()
    
    # In a real scenario, you would fetch these class names from the dataset metadata
    # e.g., info.features['label'].names
    mock_classes = ["palak_paneer", "dal_makhani", "chole_bhature", "apple_pie"]
    
    print("Inference System Ready.")
    print("Use the 'analyze_food_image' function to test an image.")
    # Example: print(detector.analyze_food_image("path_to_image.jpg", mock_classes))
