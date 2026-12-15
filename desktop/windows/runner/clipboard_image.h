#pragma once

#include <flutter/method_channel.h>
#include <flutter/standard_method_codec.h>
#include <windows.h>
#include <wincodec.h>
#include <wrl/client.h>
#include <vector>

namespace clipboard_image {
using Microsoft::WRL::ComPtr;
using Value = flutter::EncodableValue;

// Encode the system bitmap into memory. No scratch files or file-list reads.
inline bool Encode(IWICImagingFactory* factory, IWICBitmap* bitmap, UINT width,
                   UINT height, std::vector<uint8_t>* data) {
  ComPtr<IStream> stream;
  ComPtr<IWICBitmapEncoder> encoder;
  ComPtr<IWICBitmapFrameEncode> frame;
  WICPixelFormatGUID format = GUID_WICPixelFormat32bppBGR;
  if (FAILED(CreateStreamOnHGlobal(nullptr, TRUE, &stream)) ||
      FAILED(
          factory->CreateEncoder(GUID_ContainerFormatPng, nullptr, &encoder)) ||
      FAILED(encoder->Initialize(stream.Get(), WICBitmapEncoderNoCache)) ||
      FAILED(encoder->CreateNewFrame(&frame, nullptr)) ||
      FAILED(frame->Initialize(nullptr)) ||
      FAILED(frame->SetSize(width, height)) ||
      FAILED(frame->SetPixelFormat(&format))) {
    return false;
  }
  ComPtr<IWICBitmapSource> source;
  if (FAILED(WICConvertBitmapSource(format, bitmap, &source)) ||
      FAILED(frame->WriteSource(source.Get(), nullptr)) ||
      FAILED(frame->Commit()) || FAILED(encoder->Commit())) {
    return false;
  }
  STATSTG stat{};
  if (FAILED(stream->Stat(&stat, STATFLAG_NONAME)) || stat.cbSize.HighPart ||
      FAILED(stream->Seek(LARGE_INTEGER{}, STREAM_SEEK_SET, nullptr))) {
    return false;
  }
  data->resize(stat.cbSize.LowPart);
  ULONG read = 0;
  return SUCCEEDED(stream->Read(data->data(), stat.cbSize.LowPart, &read)) &&
         read == stat.cbSize.LowPart;
}

inline void Register(flutter::BinaryMessenger* messenger) {
  flutter::MethodChannel<Value> channel(
      messenger, "org.openpak.community/clipboard",
      &flutter::StandardMethodCodec::GetInstance());
  channel.SetMethodCallHandler(
      [](const flutter::MethodCall<Value>& call,
         std::unique_ptr<flutter::MethodResult<Value>> result) {
        if (call.method_name() != "readPng") {
          result->NotImplemented();
          return;
        }
        if (!IsClipboardFormatAvailable(CF_BITMAP)) {
          result->Success();
          return;
        }
        ComPtr<IWICImagingFactory> factory;
        if (FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr,
                                    CLSCTX_INPROC_SERVER,
                                    IID_PPV_ARGS(&factory))) ||
            !OpenClipboard(nullptr)) {
          result->Error("image", "Cannot read clipboard");
          return;
        }
        auto handle = static_cast<HBITMAP>(GetClipboardData(CF_BITMAP));
        ComPtr<IWICBitmap> bitmap;
        const HRESULT copied =
            handle ? factory->CreateBitmapFromHBITMAP(
                         handle, nullptr, WICBitmapIgnoreAlpha, &bitmap)
                   : E_FAIL;
        CloseClipboard();
        UINT width = 0, height = 0;
        if (FAILED(copied) || FAILED(bitmap->GetSize(&width, &height))) {
          result->Error("image", "Cannot read image");
          return;
        }
        if (width > 4096 || height > 4096 || width * height > 12000000) {
          result->Error("size", "Image too large");
          return;
        }
        std::vector<uint8_t> bytes;
        if (!Encode(factory.Get(), bitmap.Get(), width, height, &bytes)) {
          result->Error("image", "Cannot encode PNG");
          return;
        }
        result->Success(Value(std::move(bytes)));
      });
}
}  // namespace clipboard_image
