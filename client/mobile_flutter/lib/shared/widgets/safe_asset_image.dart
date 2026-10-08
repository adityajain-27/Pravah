import 'package:flutter/material.dart';

/// Image.asset that never shows Flutter's red "Unable to load asset" error:
/// if the file is missing it paints a neutral gradient placeholder instead.
class SafeAssetImage extends StatelessWidget {
  final String path;
  final double? width;
  final double? height;
  final BoxFit fit;
  const SafeAssetImage(this.path, {super.key, this.width, this.height, this.fit = BoxFit.cover});

  @override
  Widget build(BuildContext context) {
    return Image.asset(
      path,
      width: width,
      height: height,
      fit: fit,
      errorBuilder: (_, __, ___) => Container(
        width: width,
        height: height,
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [Color(0xFF0F766E), Color(0xFF134E4A)],
          ),
        ),
        child: const Center(child: Icon(Icons.landscape_rounded, color: Colors.white54)),
      ),
    );
  }
}
