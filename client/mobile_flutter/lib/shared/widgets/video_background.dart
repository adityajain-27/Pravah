import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

/// Muted, looping, full-bleed background video. Shows [poster] until the
/// video is ready (or forever, if it fails to load) so the screen never
/// renders blank — a slow device or a missing asset just means a static
/// photo instead of motion, never an error the user sees.
class VideoBackground extends StatefulWidget {
  final String asset;
  final String? poster;
  final double opacity;
  const VideoBackground({super.key, required this.asset, this.poster, this.opacity = 0.6});

  @override
  State<VideoBackground> createState() => _VideoBackgroundState();
}

class _VideoBackgroundState extends State<VideoBackground> with WidgetsBindingObserver {
  VideoPlayerController? _controller;
  bool _ready = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _init();
  }

  Future<void> _init() async {
    try {
      final c = VideoPlayerController.asset(widget.asset);
      await c.initialize();
      await c.setLooping(true);
      await c.setVolume(0);
      await c.play();
      if (!mounted) {
        c.dispose();
        return;
      }
      setState(() {
        _controller = c;
        _ready = true;
      });
    } catch (_) {
      // Poster keeps showing — see class doc.
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _controller?.play();
    } else {
      _controller?.pause();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = _controller;
    return Stack(
      fit: StackFit.expand,
      children: [
        if (widget.poster != null)
          Image.asset(widget.poster!, fit: BoxFit.cover, errorBuilder: (_, __, ___) => const SizedBox.shrink()),
        if (c != null)
          AnimatedOpacity(
            opacity: _ready ? widget.opacity : 0,
            duration: const Duration(milliseconds: 700),
            child: FittedBox(
              fit: BoxFit.cover,
              child: SizedBox(width: c.value.size.width, height: c.value.size.height, child: VideoPlayer(c)),
            ),
          ),
      ],
    );
  }
}