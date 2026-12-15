#pragma once

#include <flutter_linux/flutter_linux.h>
#include <gtk/gtk.h>

// Only respond to an explicit paste in a focused message editor.
static void image_ready(GtkClipboard*, GdkPixbuf* image, gpointer data) {
  g_autoptr(FlMethodCall) call = FL_METHOD_CALL(data);
  if (!image) {
    fl_method_call_respond_success(call, nullptr, nullptr);
    return;
  }
  const int width = gdk_pixbuf_get_width(image);
  const int height = gdk_pixbuf_get_height(image);
  if (width > 4096 || height > 4096 || width * height > 12000000) {
    fl_method_call_respond_error(call, "size", "Image too large", nullptr,
                                 nullptr);
    return;
  }
  g_autofree gchar* buffer = nullptr;
  gsize size = 0;
  if (!gdk_pixbuf_save_to_buffer(image, &buffer, &size, "png", nullptr,
                                 nullptr)) {
    fl_method_call_respond_error(call, "image", "Cannot encode PNG", nullptr,
                                 nullptr);
    return;
  }
  g_autoptr(FlValue) bytes =
      fl_value_new_uint8_list(reinterpret_cast<const guint8*>(buffer), size);
  fl_method_call_respond_success(call, bytes, nullptr);
}

static void register_image_paste(FlView* view) {
  g_autoptr(FlStandardMethodCodec) codec = fl_standard_method_codec_new();
  g_autoptr(FlMethodChannel) channel = fl_method_channel_new(
      fl_engine_get_binary_messenger(fl_view_get_engine(view)),
      "org.openpak.community/clipboard", FL_METHOD_CODEC(codec));
  fl_method_channel_set_method_call_handler(
      channel,
      [](FlMethodChannel*, FlMethodCall* call, gpointer) {
        if (g_strcmp0(fl_method_call_get_name(call), "readPng") != 0) {
          fl_method_call_respond_not_implemented(call, nullptr);
          return;
        }
        gtk_clipboard_request_image(gtk_clipboard_get(GDK_SELECTION_CLIPBOARD),
                                    image_ready, g_object_ref(call));
      },
      nullptr, nullptr);
}
